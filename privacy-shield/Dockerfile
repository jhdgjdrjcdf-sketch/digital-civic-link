
FROM rust:1-bookworm AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    g++ \
    && rm -rf /var/lib/apt/lists/*

COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY security-engine ./security-engine

RUN g++ -std=c++20 -O2 \
    -Wall -Wextra -Wpedantic -Werror \
    security-engine/main.cpp \
    -o /usr/local/bin/dcl-security-analyzer

RUN cargo build --release --locked

FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system appuser \
    && useradd --system --gid appuser appuser

WORKDIR /app

COPY --from=builder \
    /app/target/release/dcl-privacy-shield \
    /app/server

COPY --from=builder \
    /usr/local/bin/dcl-security-analyzer \
    /usr/local/bin/dcl-security-analyzer

ENV HOST=0.0.0.0
ENV PORT=8080

USER appuser

EXPOSE 8080

CMD ["/app/server"]
