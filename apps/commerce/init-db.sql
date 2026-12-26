\getenv db COMMERCE_DB
\getenv role COMMERCE_USER
\getenv password COMMERCE_PASSWORD

CREATE ROLE :"role" LOGIN PASSWORD :'password';
CREATE DATABASE :"db" OWNER :"role";
