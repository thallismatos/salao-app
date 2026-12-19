# node:sqlite (usado pelo app) só dispensa opção experimental a partir da 22.13; a tag 22-slim recebe as correções de segurança.
FROM node:22.13.0-slim
ENV NODE_ENV=production DATA_DIR=/dados BACKUP_DIR=/backups PORT=8080
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
COPY scripts ./scripts
RUN mkdir -p /dados /backups && chown -R node:node /dados /backups /app
USER node
EXPOSE 8080
VOLUME ["/dados", "/backups"]
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/saude').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--no-warnings", "server/server.js"]
