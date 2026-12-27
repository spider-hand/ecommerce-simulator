.PHONY: up down

up:
	docker compose up --build --wait --wait-timeout 120
	docker compose exec -T kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:19092 \
		--create --if-not-exists --topic order-created --partitions 1 --replication-factor 1

down:
	docker compose down --volumes
