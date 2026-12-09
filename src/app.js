const express = require('express');
const path = require('path');
const cors = require('cors');
require('dotenv').config();

const apiRoutes = require('./routes/api.routes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// Healthcheck
app.get('/api/health', (req, res) => {
  res.json({ ok: true, sistema: 'Control Financiero y Cuotas de Asociación', motor: 'PostgreSQL' });
});

// Rutas REST API
app.use('/api', apiRoutes);

app.listen(PORT, () => {
  console.log(`Servidor ejecutándose en http://localhost:${PORT}`);
});