from datetime import datetime, timedelta, timezone

from pyflink.common import Duration, Types, WatermarkStrategy
from pyflink.common.watermark_strategy import TimestampAssigner
from pyflink.datastream.functions import KeyedProcessFunction
from pyflink.datastream.state import ValueStateDescriptor

from orders import valid_orders


# Both sales and best sellers accept corrections for three seconds.
ALLOWED_LATENESS_MS = 3000


class DeduplicateOrders(KeyedProcessFunction):
    def open(self, runtime_context):
        # open runs once per worker instance. Flink keeps a separate boolean
        # for each (simulation ID, order ID) selected by key_by below.
        self.seen = runtime_context.get_state(ValueStateDescriptor("seen", Types.BOOLEAN()))

    def process_element(self, value, ctx):
        # Flink calls this for each valid order and selects its key automatically.
        # Only the first copy reaches yield. Later copies produce no output.
        if not self.seen.value():
            self.seen.update(True)

            yield value


def order_key(order):
    return order["simulationId"].lower(), order["orderId"].lower()


def confirmed_orders(messages):
    # Drop invalid events before they can mark an order ID as seen.
    orders = messages.flat_map(valid_orders)

    # Two simulations can use the same order ID independently.
    return orders.key_by(order_key, key_type=Types.TUPLE([Types.STRING(), Types.STRING()])).process(
        DeduplicateOrders()
    )


class ConfirmationTimestamp(TimestampAssigner):
    def extract_timestamp(self, value, record_timestamp):
        # Flink expects milliseconds since 1970-01-01 UTC. This timestamp decides
        # which second owns the order, even if Kafka delivers it much later.
        confirmed_at = datetime.fromisoformat(value["confirmedAt"])
        epoch = datetime(1970, 1, 1, tzinfo=timezone.utc)

        return (confirmed_at - epoch) // timedelta(milliseconds=1)


def assign_order_time(orders):
    # A watermark tells downstream windows how far event time has progressed.
    # It trails the greatest confirmedAt seen so far by about one second.
    # Without newer orders, waiting on the wall clock alone won't advance it.
    strategy = WatermarkStrategy.for_bounded_out_of_orderness(
        Duration.of_seconds(1)
    ).with_timestamp_assigner(ConfirmationTimestamp())

    return orders.assign_timestamps_and_watermarks(strategy)
