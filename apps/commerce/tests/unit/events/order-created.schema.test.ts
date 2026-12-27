import assert from 'node:assert/strict'
import test from 'node:test'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { fullFormats } from 'ajv-formats/dist/formats.js'
import producer from '../../../src/events/order-created.example.json' with { type: 'json' }
import schema from '../../../src/events/order-created.schema.json' with { type: 'json' }

const ajv = new Ajv2020({ formats: fullFormats })
const validate = ajv.compile(schema)

const consumer = {
  eventType: 'OrderCreated',
  simulationId: 'dd3af48a-d862-4651-86bc-649b8b34000e',
  orderId: '0278de98-525f-41c7-ade1-c0bbdfbbc916',
  confirmedAt: '2028-02-29T01:02:03Z',
  totalCents: 8800,
  items: [
    { productId: 'keyboard', quantity: 1, unitPriceCents: 5900 },
    { productId: 'mouse', quantity: 1, unitPriceCents: 2900 },
  ],
}

for (const [name, fixture] of Object.entries({ producer, consumer })) {
  test(`accepts the ${name} fixture`, () => {
    // Use a single-line or multi-line confirmed order.
    const { items, totalCents } = fixture

    // Validate the fixture against the shared contract.
    const accepted = validate(fixture)

    // Expect a valid event with a total matching its items.
    assert.equal(accepted, true, ajv.errorsText(validate.errors))
    assert.equal(totalCents, items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0))
  })
}

const item = producer.items[0]

function withoutField(value: Record<string, unknown>, field: string) {
  const copy = { ...value }

  delete copy[field]

  return copy
}

const invalidEvents: Record<string, unknown> = {
  'another event type': { ...producer, eventType: 'OrderCancelled' },
  'invalid simulation ID': { ...producer, simulationId: 'invalid' },
  'invalid order ID': { ...producer, orderId: 'invalid' },
  'impossible date': { ...producer, confirmedAt: '2026-02-29T12:00:00Z' },
  'missing time zone': { ...producer, confirmedAt: '2026-01-01T12:00:00' },
  'UTC offset without Z': { ...producer, confirmedAt: '2026-01-01T12:00:00+00:00' },
  'offset timestamp': { ...producer, confirmedAt: '2026-01-01T12:00:00+09:00' },
  'zero total': { ...producer, totalCents: 0 },
  'fractional total': { ...producer, totalCents: 1.5 },
  'empty items': { ...producer, items: [] },
  'unknown event field': { ...producer, eventId: producer.orderId },
  'empty product ID': { ...producer, items: [{ ...item, productId: '' }] },
  'zero quantity': { ...producer, items: [{ ...item, quantity: 0 }] },
  'fractional quantity': { ...producer, items: [{ ...item, quantity: 1.5 }] },
  'negative unit price': { ...producer, items: [{ ...item, unitPriceCents: -1 }] },
  'fractional unit price': { ...producer, items: [{ ...item, unitPriceCents: 1.5 }] },
  'unknown item field': { ...producer, items: [{ ...item, discount: 0 }] },
}

for (const field of Object.keys(producer)) {
  invalidEvents[`missing ${field}`] = withoutField(producer, field)
}

for (const field of Object.keys(item)) {
  invalidEvents[`missing ${field}`] = { ...producer, items: [withoutField(item, field)] }
}

for (const [name, event] of Object.entries(invalidEvents)) {
  test(`rejects ${name}`, () => {
    // Each case changes one field of the valid producer fixture.
    const payload = structuredClone(event)

    // Validate the malformed event.
    const accepted = validate(payload)

    // The contract must reject the change.
    assert.equal(accepted, false)
  })
}
