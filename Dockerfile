FROM ghcr.io/oracle/oraclelinux8-instantclient:19 AS instantclient

FROM node:24-bookworm-slim
                              

RUN apt-get update \
 && apt-get install -y --no-install-recommends libaio1 \
 && rm -rf /var/lib/apt/lists/*

# Copia as libs do Instant Client da imagem oficial
COPY --from=instantclient /usr/lib/oracle/19*/client64/lib/ /opt/oracle/instantclient/ 
RUN echo /opt/oracle/instantclient > /etc/ld.so.conf.d/oracle-instantclient.conf && ldconfig

ENV LD_LIBRARY_PATH=/opt/oracle/instantclient \
    NODE_ENV=production

WORKDIR /src
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

# Pastas que a aplicação escreve; o usuário "node" (sem privilégios) precisa ser o dono delas
# RUN mkdir -p data saida && chown -R node:node data saida
# USER node

EXPOSE 3000
CMD ["node", "src/server.js"]
