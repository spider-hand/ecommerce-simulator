import json

import pytest

from orders import valid_orders


def test_accepts_the_amount_supplied_by_commerce(order):
    # Use a schema-valid total that differs from the sum of the lines.
    order["totalCents"] = 3000

    # Decode the published event.
    actual = list(valid_orders(json.dumps(order)))

    # The consumer leaves pricing to Commerce.
    assert actual == [order]


@pytest.mark.parametrize(("change", "reason"), [
    pytest.param({"orderId": "invalid"}, "$.orderId: format", id="invalid-order-uuid"),
    pytest.param({"confirmedAt": "2026-02-29T00:00:00Z"}, "$.confirmedAt: format", id="nonexistent-date"),
    pytest.param({"confirmedAt": "2026-01-01T12:00:00+00:00"}, "$.confirmedAt: pattern", id="missing-z-suffix"),
    pytest.param({"extra": True}, "$: additionalProperties", id="unknown-field"),
    pytest.param({"items": []}, "$.items: minItems", id="empty-items"),
    pytest.param({"totalCents": 0}, "$.totalCents: minimum", id="zero-total"),
])
def test_rejects_schema_violations(order, change, reason, caplog):
    # Change one aspect of the shared example.
    payload = json.dumps(order | change)

    # Validate the event.
    actual = list(valid_orders(payload))

    # The warning identifies the field and the failed schema rule.
    assert actual == []
    assert f"Invalid OrderCreated at {reason}" in caplog.messages


@pytest.mark.parametrize(("payload", "reason"), [
    pytest.param("{", "Invalid OrderCreated JSON:", id="malformed-json"),
    pytest.param("{}", "Invalid OrderCreated at $: required", id="missing-required-fields"),
])
def test_skips_broken_or_incomplete_messages(payload, reason, caplog):
    # Use malformed JSON or an object missing the required fields.
    messages = valid_orders(payload)

    # Consume the validation output.
    actual = list(messages)

    # The error is reported without stopping the stream.
    assert not actual
    assert reason in caplog.text
