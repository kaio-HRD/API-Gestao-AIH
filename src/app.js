const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const swaggerUi = require('swagger-ui-express');

const env = require('./config/env');
const auth = require('./middlewares/auth');
const notFound = require('./middlewares/notFound');
const errorHandler = require('./middlewares/errorHandler');
const routes = require('./routes');

const app = express();

// Documentação (antes do helmet e do auth)
const openapi = YAML.parse(fs.readFileSync(path.join(__dirname, '../docs/openapi.yaml'), 'utf8'));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi));
app.get('/api-docs.json', (_req, res) => res.json(openapi));

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json({ limit: '1mb' }));
if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// AUTH: quando houver autenticação, o middleware entra aqui, antes das rotas
// (src/middlewares/auth.js está vazio). Se /health precisar ficar público, monte-o antes desta linha.
app.use(env.API_PREFIX, auth, routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
