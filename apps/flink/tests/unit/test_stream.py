from unittest.mock import Mock

import pytest

from stream import DeduplicateOrders


@pytest.fixture
def deduplication():
    # The order is confirmed 500 ms into the first second of event time.
    ctx = Mock()
    ctx.timestamp.return_value = 500

    process = DeduplicateOrders()
    process.seen = Mock()

    return process, ctx, ctx.timer_service.return_value


def test_replay_before_expiry_does_not_extend_retention(order, deduplication):
    # The order is unseen on first delivery and already recorded on replay.
    process, ctx, timers = deduplication
    timers.current_watermark.return_value = 0
    process.seen.value.side_effect = [False, True]

    # Deliver once, then replay just before the last ranking window is safe to forget.
    first = list(process.process_element(order, ctx))
    timers.current_watermark.return_value = 13_499
    replay = list(process.process_element(order, ctx))

    # Only the first delivery reaches both aggregates and schedules cleanup.
    assert first == [order]
    assert replay == []
    process.seen.update.assert_called_once_with(True)
    timers.register_event_time_timer.assert_called_once_with(13_500)
    timers.register_processing_time_timer.assert_not_called()


@pytest.mark.parametrize("watermark", [13_500, 13_501])
def test_replay_after_cleanup_cannot_recreate_state(order, deduplication, watermark):
    # The timer fires for the current key before its next delivery.
    process, ctx, timers = deduplication
    timers.current_watermark.return_value = watermark
    process.seen.value.return_value = None

    # Clear the key and replay the original event at or after the deadline.
    emitted = list(process.on_timer(13_500, ctx))
    replay = list(process.process_element(order, ctx))

    # The expired order stays out of the aggregates and needs no new timer.
    process.seen.clear.assert_called_once_with()
    assert emitted == []
    assert replay == []
    process.seen.update.assert_not_called()
    timers.register_event_time_timer.assert_not_called()
