import json
from unittest.mock import Mock

from pyflink.common import Types
from pyflink.datastream import StreamExecutionEnvironment

from product_sales import product_sales
from stream import OrderClock, assign_order_time, confirmed_orders


def test_sliding_windows_count_units_by_product_and_simulation(order):
    # The first order sits exactly at the start of [5, 15). The last one
    # sits at the exclusive end and must first appear in [6, 16).
    hub = order["items"][0]
    cable = {"productId": "cable", "quantity": 1, "unitPriceCents": 500}
    first = order | {
        "confirmedAt": "1970-01-01T00:00:05.000Z",
        "items": [hub, cable],
        "totalCents": 5300,
    }
    second = order | {
        "orderId": "a1b2c3d4-5678-4abc-8def-123456789013",
        "confirmedAt": "1970-01-01T00:00:12.000Z",
    }
    last = order | {
        "orderId": "a1b2c3d4-5678-4abc-8def-123456789014",
        "confirmedAt": "1970-01-01T00:00:15.000Z",
        "items": [cable | {"quantity": 5}],
        "totalCents": 2500,
    }
    other = first | {"simulationId": "550e8400-e29b-41d4-a716-446655440001"}
    events = [first, first, other, second, last]

    # Run the shared validation and duplicate check before the ranking branch.
    env = StreamExecutionEnvironment.get_execution_environment()
    env.set_parallelism(1)
    messages = env.from_collection([json.dumps(event) for event in events], type_info=Types.STRING())
    results = product_sales(assign_order_time(confirmed_orders(messages)))

    with results.execute_and_collect() as rows:
        windows = {(run, end): json.loads(counts) for run, end, counts in rows}

    # Each second advances the window. The lead changes and the hub eventually expires.
    run = order["simulationId"]
    assert sorted(end for key, end in windows if key == run) == list(range(6000, 26000, 1000))
    assert windows[run, 15000] == {"usb-hub": 4, "cable": 1}
    assert windows[run, 16000] == {"usb-hub": 2, "cable": 5}
    assert windows[run, 23000] == {"cable": 5}
    assert windows[other["simulationId"], 15000] == {"usb-hub": 2, "cable": 1}


def test_ranking_clears_after_the_last_sale_and_resumes(order):
    # Drive Flink's clock callbacks explicitly so the test never sleeps.
    clock = OrderClock()
    ctx = Mock()
    ctx.get_current_key.return_value = order["simulationId"]
    timer = ctx.timer_service.return_value
    clock.first_tick_after_order = Mock()

    # A sale at 5.2 seconds is followed by silence through the correction period.
    timer.current_processing_time.return_value = 5200
    first = order | {"confirmedAt": "1970-01-01T00:00:05.200Z"}
    events = list(clock.process_element(first, ctx))
    clock.first_tick_after_order.update.assert_called_once_with(6000)
    clock.first_tick_after_order.value.return_value = 6000

    for timestamp in range(6000, 21000, 1000):
        timer.register_processing_time_timer.assert_called_once_with(timestamp)
        timer.register_processing_time_timer.reset_mock()
        events.extend(clock.on_timer(timestamp, ctx))

    # Stop ticking after the empty window closes. A later order restarts the clock.
    timer.register_processing_time_timer.assert_not_called()
    clock.first_tick_after_order.clear.assert_called_once()
    timer.current_processing_time.return_value = 30200
    later = order | {
        "orderId": "a1b2c3d4-5678-4abc-8def-123456789013",
        "confirmedAt": "1970-01-01T00:00:30.200Z",
    }
    events.extend(clock.process_element(later, ctx))
    timer.register_processing_time_timer.assert_called_once_with(31000)

    # Feed the orders and ticks through the real timestamp and ranking operators.
    env = StreamExecutionEnvironment.get_execution_environment()
    env.set_parallelism(1)
    timed = assign_order_time(env.from_collection(events))
    results = product_sales(timed)

    with results.execute_and_collect() as rows:
        rankings = {end: json.loads(counts) for _, end, counts in rows}

    # [5, 15) includes the order, [6, 16) is empty and the next sale starts fresh.
    assert rankings[15000] == {"usb-hub": 2}
    assert rankings[16000] == {}
    assert rankings[31000] == {"usb-hub": 2}
