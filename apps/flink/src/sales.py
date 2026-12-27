import os

from pyflink.common import Row, Time, Types
from pyflink.datastream.connectors.jdbc import JdbcConnectionOptions, JdbcExecutionOptions, JdbcSink
from pyflink.datastream.functions import AggregateFunction, WindowFunction
from pyflink.datastream.window import TumblingEventTimeWindows


# Simulation ID, exclusive window end (epoch ms), revenue in cents, order count.
SALES_ROW = Types.ROW([Types.STRING(), Types.LONG(), Types.LONG(), Types.INT()])


class AggregateSales(AggregateFunction):
    # Flink creates one (revenue in cents, order count) pair for each nonempty
    # second in each simulation. It keeps this pair between calls to add.
    def create_accumulator(self):
        return 0, 0

    def add(self, order, accumulator):
        revenue, count = accumulator

        # One order can contain several items. totalCents already covers them all.
        return revenue + int(order["totalCents"]), count + 1

    def get_result(self, accumulator):
        # The running pair is already the result that SalesWindowRow needs.
        return accumulator

    # AggregateFunction requires merge for windows that can combine.
    # Our fixed one-second windows never merge.
    def merge(self, a, b):
        return a[0] + b[0], a[1] + b[1]


class SalesWindowRow(WindowFunction):
    def apply(self, key, window, inputs):
        # Flink passes the one result from AggregateSales in inputs.
        # Here we can attach the simulation ID (key) and the end of the second.
        revenue, count = next(iter(inputs))

        yield Row(key, window.end, revenue, count)


def sales_history(orders):
    # Group by simulation alone so different orders contribute to the same total.
    # For example, 12:00:00.800 belongs to the window ending at 12:00:01.
    # An order confirmed at exactly 12:00:01 starts the next window.
    return (
        orders.key_by(lambda order: order["simulationId"].lower(), key_type=Types.STRING())
        .window(TumblingEventTimeWindows.of(Time.seconds(1)))
        # Emit when the watermark reaches the end of the second. Keep the totals
        # for 3 more seconds of watermark progress so late orders can correct them.
        .allowed_lateness(3000)
        .aggregate(
            AggregateSales(),
            SalesWindowRow(),
            accumulator_type=Types.TUPLE([Types.LONG(), Types.INT()]),
            output_type=SALES_ROW,
        )
    )


def sales_sink():
    connection = (
        JdbcConnectionOptions.JdbcConnectionOptionsBuilder()
        .with_url(f"jdbc:postgresql://postgres:5432/{os.environ['ANALYTICS_DB']}")
        .with_driver_name("org.postgresql.Driver")
        .with_user_name(os.environ["ANALYTICS_USER"])
        .with_password(os.environ["ANALYTICS_PASSWORD"])
        .build()
    )

    # Flink includes the late order in the new totals. For example, a late
    # 2000-cent order changes (7800, 2) to (9800, 3). Replace the same row
    # with those totals so the original 7800 cents are counted only once.
    return JdbcSink.sink(
        """
        INSERT INTO sales (simulation_id, window_end, revenue_cents, order_count)
        VALUES (?::uuid, to_timestamp(? / 1000.0), ?, ?)
        ON CONFLICT (simulation_id, window_end) DO UPDATE SET
            revenue_cents = EXCLUDED.revenue_cents,
            order_count = EXCLUDED.order_count
        """,
        SALES_ROW,
        connection,
        JdbcExecutionOptions.builder().with_batch_size(1).build(),
    )
