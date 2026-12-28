from unittest.mock import Mock

from stream import OrderClock


def test_ignores_timer_after_the_simulation_clock_has_stopped():
    # The final tick for this simulation already cleared its state.
    clock = OrderClock()
    clock.first_tick_after_order = Mock()
    clock.first_tick_after_order.value.return_value = None
    context = Mock()

    # Deliver another queued callback for the same key.
    events = list(clock.on_timer(15000, context))

    # A stale timer must neither advance the watermark nor start another timer.
    assert events == []
    context.timer_service.assert_not_called()
