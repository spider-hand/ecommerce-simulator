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
        # Keep the key until the longest window can no longer accept corrections.
        expires_at = ctx.timestamp() + RANKING_WINDOW_MS + ALLOWED_LATENESS_MS
        timers = ctx.timer_service()

        if timers.current_watermark() >= expires_at or self.seen.value():
            return

        self.seen.update(True)
        timers.register_event_time_timer(expires_at)

        yield value

    def on_timer(self, timestamp, ctx):
        self.seen.clear()

        return ()  # PyFlink expects an iterable even when the timer emits no orders.


def order_key(order):
    return order["simulationId"].lower(), order["orderId"].lower()


class ConfirmationTimestamp(TimestampAssigner):
    def extract_timestamp(self, value, record_timestamp):
        confirmed_at = datetime.fromisoformat(value["confirmedAt"])
        epoch = datetime(1970, 1, 1, tzinfo=timezone.utc)

        return (confirmed_at - epoch) // timedelta(milliseconds=1)


def confirmed_orders(messages):
    strategy = WatermarkStrategy.for_bounded_out_of_orderness(
        Duration.of_millis(WATERMARK_DELAY_MS)
    ).with_timestamp_assigner(ConfirmationTimestamp())

    orders = messages.flat_map(valid_orders).assign_timestamps_and_watermarks(strategy)

    return orders.key_by(order_key, key_type=Types.TUPLE([Types.STRING(), Types.STRING()])).process(
        DeduplicateOrders()
    )
