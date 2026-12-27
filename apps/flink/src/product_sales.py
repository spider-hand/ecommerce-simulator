import json
from collections import Counter

from pyflink.common import Row, Time, Types
from pyflink.datastream.functions import AggregateFunction, WindowFunction
from pyflink.datastream.window import SlidingEventTimeWindows

from analytics import analytics_sink
from stream import ALLOWED_LATENESS_MS, RANKING_WINDOW_MS


# One row carries the simulation ID, window end in milliseconds and all product counts.
PRODUCT_SALES_ROW = Types.ROW([Types.STRING(), Types.LONG(), Types.STRING()])


class CountUnitsSold(AggregateFunction):
    def create_accumulator(self):
        # Flink creates a separate counter for each simulation and ten-second window.
        return Counter()

    def add(self, order, counts):
        # An order for two hubs and one cable adds 2 to hub and 1 to cable.
        for item in order["items"]:
            counts[item["productId"]] += int(item["quantity"])

        return counts

    def get_result(self, counts):
        return counts

    def merge(self, a, b):
        return a + b


class ProductSalesWindowRow(WindowFunction):
    def apply(self, key, window, inputs):
        # CountUnitsSold gives us one counter for the whole window. Sending it
        # as one JSON object lets PostgreSQL replace every product in one call.
        counts = next(iter(inputs))

        yield Row(key, window.end, json.dumps(counts))


def product_sales(orders):
    # At second 15 the window covers [5, 15). At second 16 it covers [6, 16).
    # Flink adds each order to all ten windows containing its confirmation time.
    return (
        orders.key_by(lambda order: order["simulationId"].lower(), key_type=Types.STRING())
        .window(SlidingEventTimeWindows.of(Time.milliseconds(RANKING_WINDOW_MS), Time.seconds(1)))
        .allowed_lateness(ALLOWED_LATENESS_MS)
        .aggregate(CountUnitsSold(), ProductSalesWindowRow(), output_type=PRODUCT_SALES_ROW)
    )


def product_sales_sink():
    # Each simulation has one row. Replacing the JSON also removes products
    # absent from the new window. Equal end times allow late corrections,
    # while earlier windows cannot overwrite a newer ranking.
    return analytics_sink(
        """
        INSERT INTO product_sales (simulation_id, window_end, ranking)
        VALUES (?::uuid, to_timestamp(? / 1000.0), ?::jsonb)
        ON CONFLICT (simulation_id) DO UPDATE SET
            window_end = EXCLUDED.window_end,
            ranking = EXCLUDED.ranking
        WHERE EXCLUDED.window_end >= product_sales.window_end
        """,
        PRODUCT_SALES_ROW,
    )
