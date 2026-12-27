from pyflink.common import WatermarkStrategy
from pyflink.common.serialization import SimpleStringSchema
from pyflink.datastream import StreamExecutionEnvironment
from pyflink.datastream.connectors.kafka import KafkaOffsetsInitializer, KafkaSource

from product_sales import product_sales, product_sales_sink
from sales import sales_history, sales_sink
from stream import assign_order_time, confirmed_orders


JOB_NAME = "confirmed-orders"


def main():
    env = StreamExecutionEnvironment.get_execution_environment()
    source = (
        KafkaSource.builder()
        .set_bootstrap_servers("kafka:19092")
        .set_topics("order-created")
        .set_group_id(JOB_NAME)
        .set_starting_offsets(KafkaOffsetsInitializer.earliest())
        .set_value_only_deserializer(SimpleStringSchema())
        .build()
    )

    # Kafka supplies one JSON message per order event. We set the clock later,
    # once confirmed_orders has removed invalid messages and duplicate orders.
    messages = env.from_source(source, WatermarkStrategy.no_watermarks(), "order-created")
    orders = assign_order_time(confirmed_orders(messages))

    # sales_history groups orders into seconds. The sink writes each result to PostgreSQL.
    sales_history(orders).add_sink(sales_sink())

    # The same orders also feed the ranking. Both branches use confirmedAt
    # and share the validation, duplicate check and watermark above.
    product_sales(orders).add_sink(product_sales_sink())

    # The calls above describe the pipeline. execute starts processing the stream.
    env.execute(JOB_NAME)


if __name__ == "__main__":
    main()
