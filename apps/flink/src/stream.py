from pyflink.common import Types
from pyflink.datastream.functions import KeyedProcessFunction
from pyflink.datastream.state import ValueStateDescriptor

from orders import valid_orders


class FirstOrder(KeyedProcessFunction):
    def open(self, runtime_context):
        self.seen = runtime_context.get_state(ValueStateDescriptor("seen", Types.BOOLEAN()))

    def process_element(self, value, ctx):
        if not self.seen.value():
            self.seen.update(True)

            # Record when Flink first accepts this order, even if Kafka delivered it late.
            yield value, ctx.timer_service().current_processing_time()


def order_key(order):
    return order["simulationId"].lower(), order["orderId"].lower()


def confirmed_orders(messages):
    # Drop invalid events before they can mark an order ID as seen.
    orders = messages.flat_map(valid_orders)

    # Flink scopes FirstOrder.seen to each (simulation ID, order ID) pair.
    # A replay is skipped, but the same order ID in another simulation passes.
    return orders.key_by(order_key, key_type=Types.TUPLE([Types.STRING(), Types.STRING()])).process(
        FirstOrder()
    )
