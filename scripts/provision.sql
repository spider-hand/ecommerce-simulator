\getenv commerce_db COMMERCE_DB
\getenv commerce_user COMMERCE_USER
\getenv commerce_password COMMERCE_PASSWORD
\getenv analytics_db ANALYTICS_DB
\getenv analytics_user ANALYTICS_USER
\getenv analytics_password ANALYTICS_PASSWORD

CREATE TEMP TABLE services (
  db_name text UNIQUE CHECK (db_name NOT IN ('postgres', 'template0', 'template1')),
  role_name text UNIQUE CHECK (role_name <> 'postgres'),
  login_password text
);

INSERT INTO services VALUES
  (:'commerce_db', :'commerce_user', :'commerce_password'),
  (:'analytics_db', :'analytics_user', :'analytics_password');

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', role_name, login_password)
FROM services
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name)
\gexec

SELECT format('CREATE DATABASE %I OWNER %I', db_name, role_name)
FROM services
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = db_name)
\gexec

REVOKE CONNECT ON DATABASE :"commerce_db", :"analytics_db", postgres, template1 FROM PUBLIC;

GRANT CONNECT ON DATABASE :"commerce_db" TO :"commerce_user";
GRANT CONNECT ON DATABASE :"analytics_db" TO :"analytics_user";
