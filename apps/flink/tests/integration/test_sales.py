import json

from pyflink.common import Types
from pyflink.datastream import StreamExecutionEnvironment

from sales import sales_history
from stream import assign_order_time, confirmed_orders


def test_sales_by_confirmation_second_and_simulation(order):
    # Send two orders in one second, a replay, an exact boundary and a gap.
    first = order | {"confirmedAt": "1970-01-01T00:00:00.200Z"}
    second = first | {
        "orderId": "a1b2c3d4-5678-4abc-8def-123456789013",
        "confirmedAt": "1970-01-01T00:00:00.999Z",
        "totalCents": 3000,
    }
    boundary = first | {
        "orderId": "a1b2c3d4-5678-4abc-8def-123456789014",
        "confirmedAt": "1970-01-01T00:00:01.000Z",
    }
    later = first | {
        "orderId": "a1b2c3d4-5678-4abc-8def-123456789015",
        "confirmedAt": "1970-01-01T00:00:03.000Z",
    }
    other = first | {"simulationId": "550e8400-e29b-41d4-a716-446655440001"}
    events = [first, second, first, other, boundary, later]

    # Run the same event-time operators as the Kafka job.
    env = StreamExecutionEnvironment.get_execution_environment()
    env.set_parallelism(1)
    messages = env.from_collection([json.dumps(event) for event in events], type_info=Types.STRING())
    results = sales_history(assign_order_time(confirmed_orders(messages)))

    with results.execute_and_collect() as rows:
        actual = sorted(tuple(row) for row in rows)

    # Each nonempty second counts unique orders, even for multi-unit purchases.
    simulation = order["simulationId"]
    assert actual == [
        (simulation, 1000, 7800, 2),
        (simulation, 2000, 4800, 1),
        (simulation, 4000, 4800, 1),
        (other["simulationId"], 1000, 4800, 1),
    ]
