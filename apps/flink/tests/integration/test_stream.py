import json

from pyflink.common import Types
from pyflink.datastream import StreamExecutionEnvironment

from stream import confirmed_orders


def test_first_valid_order_per_simulation_keeps_its_confirmation_time(order):
    # Feed a finite stream through the same operators as the Kafka job.
    order = order | {"confirmedAt": "1970-01-01T00:00:30.000Z"}
    second = order | {
        "orderId": "a1b2c3d4-5678-4abc-8def-123456789013",
        "confirmedAt": "1970-01-01T00:00:30.125Z",
    }
    other_run = order | {"simulationId": "550e8400-e29b-41d4-a716-446655440001"}
    events = [
        order | {"totalCents": 0},
        order,
        order,
        second,
        other_run,
        order | {"orderId": order["orderId"].upper()},
    ]

    env = StreamExecutionEnvironment.get_execution_environment()
    env.set_parallelism(1)
    messages = env.from_collection([json.dumps(event) for event in events], type_info=Types.STRING())

    # Collect the validated, deduplicated orders.
    with confirmed_orders(messages).execute_and_collect() as records:
        actual = list(records)

    # Preserve each accepted event, including its original confirmation time.
    assert actual == [order, second, other_run]
