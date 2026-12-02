
const express = require('express');
const crypto = require('crypto');
const authMiddleware = require('../middleware/authMiddleware');

module.exports = function (db) {
    const router = express.Router();

    const tiposPermitidos = [
        'MEDICAL',
        'ACCIDENT',
        'FIRE',
        'FLOOD',
        'LANDSLIDE',
        'VIOLENCE',
        'MISSING_PERSON',
        'OTHER'
    ];

    const prioridadesPermitidas = [
        'CRITICAL',
        'HIGH',
        'MEDIUM',
        'LOW'
    ];

router.get('/', authMiddleware, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT
                id,
                protocol,
                emergency_type,
                priority,
                status,
                description,
                latitude,
                longitude,
                address,
                created_at,
                updated_at
             FROM emergencies
             WHERE user_id = $1
             ORDER BY created_at DESC`,
            [req.user.id]
        );

        return res.status(200).json({
            total: result.rows.length,
            emergencias: result.rows
        });

    } catch (error) {
        console.error('Erro ao listar emergências:', error.message);

        return res.status(500).json({
            erro: 'Não foi possível consultar as emergências.'
        });
    }
});

    // ABRIR UMA NOVA EMERGENCIA
    router.post('/', authMiddleware, async (req, res) => {
        const {
            emergency_type,
            priority,
            description,
            latitude,
            longitude,
            address
        } = req.body;

        // Validar tipo de emergência
        if (
            emergency_type !== undefined &&
            !tiposPermitidos.includes(emergency_type)
        ) {
            return res.status(400).json({
                erro: 'Tipo de emergência inválido.'
            });
        }

        // Validar prioridade
        const prioridade = priority || 'HIGH';

        if (!prioridadesPermitidas.includes(prioridade)) {
            return res.status(400).json({
                erro: 'Prioridade inválida.'
            });
        }

        // Validar localização
        const lat = Number(latitude);
        const lng = Number(longitude);

        if (
            latitude === undefined ||
            longitude === undefined ||
            latitude === null ||
            longitude === null ||
            latitude === '' ||
            longitude === '' ||
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            lat < -90 ||
            lat > 90 ||
            lng < -180 ||
            lng > 180
        ) {
            return res.status(400).json({
                erro: 'Informe latitude e longitude válidas.'
            });
        }

        const tipo = emergency_type || 'OTHER';

        // Protocolo único
        const protocol = `LL-${Date.now()}-${crypto.randomUUID()
            .slice(0, 8)
            .toUpperCase()}`;

        let client;

        try {
            client = await db.connect();

            await client.query('BEGIN');

            // Criar ocorrência
            const emergencyResult = await client.query(
                `INSERT INTO emergencies (
                    protocol,
                    user_id,
                    emergency_type,
                    priority,
                    status,
                    description,
                    latitude,
                    longitude,
                    address
                )
                VALUES ($1, $2, $3, $4, 'CREATED', $5, $6, $7, $8)
                RETURNING *`,
                [
                    protocol,
                    req.user.id,
                    tipo,
                    prioridade,
                    description?.trim() || null,
                    lat,
                    lng,
                    address?.trim() || null
                ]
            );

            const emergency = emergencyResult.rows[0];

            // Registrar primeiro evento no histórico
            await client.query(
                `INSERT INTO emergency_events (
                    emergency_id,
                    user_id,
                    event_type,
                    description,
                    new_status
                )
                VALUES ($1, $2, $3, $4, $5)`,
                [
                    emergency.id,
                    req.user.id,
                    'CREATED',
                    'Solicitação de emergência registrada.',
                    'CREATED'
                ]
            );

            await client.query('COMMIT');

            return res.status(201).json({
                mensagem: 'Emergência registrada com sucesso.',
                emergencia: emergency
            });

        } catch (error) {
            if (client) {
                await client.query('ROLLBACK');
            }

            console.error('Erro ao registrar emergência:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível registrar a emergência.'
            });

        } finally {
            if (client) {
                client.release();
            }
        }
    });


router.get('/:id/events', authMiddleware, async (req, res) => {
    const emergencyId = Number(req.params.id);

    if (!Number.isInteger(emergencyId) || emergencyId <= 0) {
        return res.status(400).json({
            erro: 'ID de emergência inválido.'
        });
    }

    try {
        // Confirma que a emergência pertence ao usuário autenticado
        const emergencyResult = await db.query(
            `SELECT id, protocol, status
             FROM emergencies
             WHERE id = $1 AND user_id = $2`,
            [emergencyId, req.user.id]
        );

        if (emergencyResult.rows.length === 0) {
            return res.status(404).json({
                erro: 'Emergência não encontrada.'
            });
        }

        // Busca os acontecimentos registrados
        const eventsResult = await db.query(
            `SELECT
                id,
                event_type,
                description,
                previous_status,
                new_status,
                created_at
             FROM emergency_events
             WHERE emergency_id = $1
             ORDER BY created_at ASC`,
            [emergencyId]
        );

        return res.status(200).json({
            emergencia: emergencyResult.rows[0],
            total_eventos: eventsResult.rows.length,
            historico: eventsResult.rows
        });

    } catch (error) {
        console.error('Erro ao consultar histórico:', error);

        return res.status(500).json({
            erro: 'Não foi possível consultar o histórico.'
        });
    }
});


    return router;
};

