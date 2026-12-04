FROM rust:1-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.toml
COPY migrations ./migrations
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /app/target/release/dcl-privacy-shield /usr/local/bin/dcl-privacy-shield
ENV HOST=0.0.0.0
ENV PORT=8088
EXPOSE 8088
USER 10001:10001
ENTRYPOINT ["/usr/local/bin/dcl-privacy-shield"]
