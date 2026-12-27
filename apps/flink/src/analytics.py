import os

from pyflink.datastream.connectors.jdbc import JdbcConnectionOptions, JdbcExecutionOptions, JdbcSink


def analytics_sink(statement, row_type):
    connection = (
        JdbcConnectionOptions.JdbcConnectionOptionsBuilder()
        .with_url(f"jdbc:postgresql://postgres:5432/{os.environ['ANALYTICS_DB']}")
        .with_driver_name("org.postgresql.Driver")
        .with_user_name(os.environ["ANALYTICS_USER"])
        .with_password(os.environ["ANALYTICS_PASSWORD"])
        .build()
    )

    # Send each completed window to PostgreSQL as soon as Flink emits it.
    return JdbcSink.sink(
        statement,
        row_type,
        connection,
        JdbcExecutionOptions.builder().with_batch_size(1).build(),
    )
