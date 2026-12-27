from pyflink.common import Types, WatermarkStrategy
from pyflink.common.serialization import SimpleStringSchema
from pyflink.datastream import StreamExecutionEnvironment
from pyflink.datastream.connectors.kafka import KafkaOffsetsInitializer, KafkaSource

from stream import confirmed_orders


JOB_NAME = "confirmed-orders"


def order_summary(record):
    order, processed_at_ms = record

    return (
        f"OrderCreated simulationId={order['simulationId']} "
        f"orderId={order['orderId']} confirmedAt={order['confirmedAt']} processedAtMs={processed_at_ms}"
    )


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

    messages = env.from_source(source, WatermarkStrategy.no_watermarks(), "order-created")
    confirmed_orders(messages).map(order_summary, output_type=Types.STRING()).print()

    env.execute(JOB_NAME)


if __name__ == "__main__":
    main()
