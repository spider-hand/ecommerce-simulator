.PHONY: up down

up:
	docker compose up --build --wait --wait-timeout 120

down:
	docker compose down --volumes
