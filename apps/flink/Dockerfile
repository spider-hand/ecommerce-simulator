FROM flink:1.20.3-java17@sha256:6a2b771c073b523e43d72b46e338ce6cef25e969965444f6afe1b0bb15fa9772 AS flink

FROM flink AS python
COPY --from=ghcr.io/astral-sh/uv:0.9.18@sha256:5713fa8217f92b80223bc83aac7db36ec80a84437dbc0d04bbc659cae030d8c9 /uv /usr/local/bin/

RUN apt-get update && apt-get install -y --no-install-recommends build-essential

# ARM64 builds of pemja need JNI headers, which the runtime JRE omits.
COPY --from=eclipse-temurin:17-jdk-jammy@sha256:163b4478e9f04b27dfa6e0c598fe27727b7bf79b75acd2638cff9d264c258735 /opt/java/openjdk/include /opt/java/openjdk/include

ENV UV_PYTHON_INSTALL_DIR=/opt/python \
    UV_PROJECT_ENVIRONMENT=/opt/venv

WORKDIR /build
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev

FROM python AS test-dependencies
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked

FROM flink AS runtime
COPY --from=python /opt/python /opt/python

ENV PATH="/opt/venv/bin:${PATH}" \
    PYTHONPATH=/opt/flink/src

ADD --chmod=644 --checksum=sha256:b860724fd97d7da0901bfc3859680442f4c1aa2b35ab944407558b393a1cf93e \
    https://repo.maven.apache.org/maven2/org/apache/flink/flink-sql-connector-kafka/3.4.0-1.20/flink-sql-connector-kafka-3.4.0-1.20.jar /opt/flink/lib/

# PyFlink 1.20 JdbcSink calls createRowJdbcStatementBuilder, removed in JDBC 3.2.
ADD --chmod=644 --checksum=sha256:141b294306ceabc82fee624e12c6844cf4777ee0dd529f376d18ee98af2d9c9c \
    https://repo.maven.apache.org/maven2/org/apache/flink/flink-connector-jdbc/3.1.2-1.18/flink-connector-jdbc-3.1.2-1.18.jar /opt/flink/lib/
ADD --chmod=644 --checksum=sha256:cab1cd67cfa25c25de4348e532298028288a877ba01c77d1619fe45416193387 \
    https://repo.maven.apache.org/maven2/org/postgresql/postgresql/42.7.10/postgresql-42.7.10.jar /opt/flink/lib/

FROM runtime AS test
COPY --from=test-dependencies /opt/venv /opt/venv
COPY src/ /opt/flink/src/
COPY tests/ /opt/flink/tests/
CMD ["python", "-m", "pytest", "-q", "tests"]

FROM runtime
COPY --from=python /opt/venv /opt/venv
COPY src/ /opt/flink/src/
