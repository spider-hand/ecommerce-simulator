import json
from time import time_ns

from pyflink.common import Types
from pyflink.datastream import StreamExecutionEnvironment

from stream import confirmed_orders


def test_first_valid_order_per_simulation_uses_flink_processing_time(order):
    # Feed a finite stream through the same operators as the Kafka job.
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

    # Bound the local Flink job's processing times with the same container clock.
    start_ms = time_ns() // 1_000_000
    with confirmed_orders(messages).execute_and_collect() as records:
        actual = list(records)
    end_ms = time_ns() // 1_000_000

    # Delayed orders keep their original payload but count when first processed.
    assert [event for event, _ in actual] == [order, second, other_run]
    assert all(start_ms <= processed_at_ms <= end_ms for _, processed_at_ms in actual)
