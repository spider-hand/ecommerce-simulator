from datetime import datetime, timedelta, timezone

from pyflink.common import Duration, Types, WatermarkStrategy
from pyflink.common.watermark_strategy import TimestampAssigner
from pyflink.datastream.functions import KeyedProcessFunction
from pyflink.datastream.state import ValueStateDescriptor

from orders import valid_orders


ALLOWED_LATENESS_MS = 3000
WATERMARK_DELAY_MS = 1000
RANKING_WINDOW_MS = 10000


class DeduplicateOrders(KeyedProcessFunction):
    def open(self, runtime_context):
        # Flink tracks each order ID separately within its simulation.
        self.seen = runtime_context.get_state(ValueStateDescriptor("seen", Types.BOOLEAN()))

    def process_element(self, value, ctx):
        if not self.seen.value():
            self.seen.update(True)

            yield value


def order_key(order):
    return order["simulationId"].lower(), order["orderId"].lower()


def confirmed_orders(messages):
    orders = messages.flat_map(valid_orders)

    return orders.key_by(order_key, key_type=Types.TUPLE([Types.STRING(), Types.STRING()])).process(
        DeduplicateOrders()
    )


class OrderClock(KeyedProcessFunction):
    def open(self, runtime_context):
        self.first_tick_after_order = runtime_context.get_state(
            ValueStateDescriptor("first-tick", Types.LONG())
        )

    def process_element(self, order, ctx):
        # Flink's built-in timer uses the system clock to call on_timer
        # even when no new orders arrive.
        timer = ctx.timer_service()

        next_second = (timer.current_processing_time() // 1000 + 1) * 1000
        self.first_tick_after_order.update(next_second)
        timer.register_processing_time_timer(next_second)

        yield order

    def on_timer(self, timestamp, ctx):
        first_tick_after_order = self.first_tick_after_order.value()

        # A queued timer can arrive after this simulation's last tick cleared its state.
        if first_tick_after_order is None:
            return

        # Flink skips windows with no input. Send an empty list once after
        # the last order so the ranking can clear when that sale expires.
        if timestamp == first_tick_after_order:
            yield {"tickMs": timestamp, "simulationId": ctx.get_current_key(), "items": []}
        else:
            yield {"tickMs": timestamp}

        stop = first_tick_after_order + RANKING_WINDOW_MS + WATERMARK_DELAY_MS + ALLOWED_LATENESS_MS

        if timestamp < stop:
            # Flink timers fire once, so schedule the next tick here.
            ctx.timer_service().register_processing_time_timer(timestamp + 1000)
        else:
            self.first_tick_after_order.clear()


class ConfirmationTimestamp(TimestampAssigner):
    def extract_timestamp(self, value, record_timestamp):
        if "tickMs" in value:
            return value["tickMs"]

        confirmed_at = datetime.fromisoformat(value["confirmedAt"])
        epoch = datetime(1970, 1, 1, tzinfo=timezone.utc)

        return (confirmed_at - epoch) // timedelta(milliseconds=1)


def assign_order_time(orders):
    strategy = WatermarkStrategy.for_bounded_out_of_orderness(
        Duration.of_millis(WATERMARK_DELAY_MS)
    ).with_timestamp_assigner(ConfirmationTimestamp())

    timed = orders.assign_timestamps_and_watermarks(strategy)

    # Drop time-only ticks after they advance the watermark.
    return timed.filter(lambda event: "simulationId" in event)


def orders_with_clock(orders):
    events = orders.key_by(
        lambda order: order["simulationId"].lower(), key_type=Types.STRING()
    ).process(OrderClock())

    return assign_order_time(events)
