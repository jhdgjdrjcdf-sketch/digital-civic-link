
FROM rust:1.85-bookworm AS builder

RUN apt-get update && \
    apt-get install -y build-essential cmake && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY engines/academy /app/engines/academy

WORKDIR /app/engines/academy/rust

RUN cargo build --release

FROM debian:bookworm-slim

RUN apt-get update && \
    apt-get install -y ca-certificates && \
    rm -rf /var/lib/apt/lists/*

COPY --from=builder \
    /app/engines/academy/rust/target/release/academy-rust \
    /usr/local/bin/academy-rust

EXPOSE 8080

CMD ["academy-rust"]
