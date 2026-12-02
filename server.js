
require('dotenv').config();

const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const app = express();
const authMiddleware = require("./middleware/authMiddleware");

app.use(cors());
app.use(express.json());


const db = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD
});

const authRoutes = require("./routes/auth")(db);
app.use("/api/auth", authRoutes);

const emergencyRoutes = require("./routes/emergencies")(db);
app.use("/api/emergencies", emergencyRoutes);

app.get('/', (req, res) => {
    res.json({
        sistema: 'LifeLink',
        mensagem: 'Backend iniciado.'
    });
});

app.get('/api/health', async (req, res) => {
    try {
        const result = await db.query(
            'SELECT current_database() AS banco'
        );

        res.json({
            status: 'conectado',
            banco: result.rows[0].banco
        });
    } catch (error) {
        console.error('Erro ao consultar o banco:', error.message);

        res.status(500).json({
            status: 'erro',
            mensagem: 'Não foi possível consultar o banco.'
        });
    }
});

app.get("/api/protected", authMiddleware, (req, res) => {
    res.json({
        mensagem: "Acesso autorizado ao LifeLink!",
        usuario: req.user
    });
});

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
    console.log(`LifeLink iniciado em http://localhost:${PORT}`);
});
