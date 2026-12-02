
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

module.exports = function (db) {
    const router = express.Router();

    // CADASTRO DE CIDADÃO
    router.post('/register', async (req, res) => {
        try {
            const {
                name,
                email,
                username,
                password,
                phone
            } = req.body;

            if (!name || !email || !username || !password) {
                return res.status(400).json({
                    erro: 'Preencha nome, e-mail, usuário e senha.'
                });
            }

            if (password.length < 8) {
                return res.status(400).json({
                    erro: 'A senha deve ter pelo menos 8 caracteres.'
                });
            }

            const normalizedEmail = email.trim().toLowerCase();
            const normalizedUsername = username.trim();

            const existing = await db.query(
                `SELECT id FROM users
                 WHERE LOWER(email) = $1
                    OR LOWER(username) = LOWER($2)
                 LIMIT 1`,
                [normalizedEmail, normalizedUsername]
            );

            if (existing.rowCount > 0) {
                return res.status(409).json({
                    erro: 'Este e-mail ou nome de usuário já está cadastrado.'
                });
            }

            const passwordHash = await bcrypt.hash(password, 12);

            const result = await db.query(
                `INSERT INTO users
                    (name, email, username, password_hash, phone, role)
                 VALUES ($1, $2, $3, $4, $5, 'CITIZEN')
                 RETURNING id, name, email, username, phone, role, created_at`,
                [
                    name.trim(),
                    normalizedEmail,
                    normalizedUsername,
                    passwordHash,
                    phone ? phone.trim() : null
                ]
            );

            return res.status(201).json({
                mensagem: 'Cadastro realizado com sucesso.',
                usuario: result.rows[0]
            });
        } catch (error) {
            console.error('Erro no cadastro:', error.message);

            if (error.code === '23505') {
                return res.status(409).json({
                    erro: 'E-mail ou nome de usuário já cadastrado.'
                });
            }

            return res.status(500).json({
                erro: 'Não foi possível concluir o cadastro.'
            });
        }
    });

    // LOGIN
    router.post('/login', async (req, res) => {
        try {
            const { login, password } = req.body;

            if (!login || !password) {
                return res.status(400).json({
                    erro: 'Informe seu e-mail ou usuário e sua senha.'
                });
            }

            const result = await db.query(
                `SELECT id, name, email, username,
                        password_hash, role, status
                 FROM users
                 WHERE LOWER(email) = LOWER($1)
                    OR LOWER(username) = LOWER($1)
                 LIMIT 1`,
                [login.trim()]
            );

            if (result.rowCount === 0) {
                return res.status(401).json({
                    erro: 'Credenciais inválidas.'
                });
            }

            const user = result.rows[0];

            if (user.status !== 'ACTIVE') {
                return res.status(403).json({
                    erro: 'Esta conta não está ativa.'
                });
            }

            const passwordMatches = await bcrypt.compare(
                password,
                user.password_hash
            );

            if (!passwordMatches) {
                return res.status(401).json({
                    erro: 'Credenciais inválidas.'
                });
            }

            if (!process.env.JWT_SECRET) {
                console.error('JWT_SECRET não configurado.');

                return res.status(500).json({
                    erro: 'Configuração de autenticação incompleta.'
                });
            }

            const token = jwt.sign(
                {
                    id: user.id,
                    role: user.role
                },
                process.env.JWT_SECRET,
                { expiresIn: '2h' }
            );

            return res.json({
                mensagem: 'Login realizado com sucesso.',
                token,
                usuario: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    username: user.username,
                    role: user.role
                }
            });
        } catch (error) {
            console.error('Erro no login:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível realizar o login.'
            });
        }
    });
    
 // CONSULTAR USUARIO AUTENTICADO
    const authMiddleware = require('../middleware/authMiddleware');

    router.get('/me', authMiddleware, async (req, res) => {
        try {
            const result = await db.query(
                `SELECT id, name, email, username, phone, role, status,
                        profile_photo, created_at
                 FROM users
                 WHERE id = $1
                 LIMIT 1`,
                [req.user.id]
            );

            if (result.rowCount === 0) {
                return res.status(404).json({
                    erro: 'Usuário não encontrado.'
                });
            }

            return res.json({
                usuario: result.rows[0]
            });
        } catch (error) {
            console.error('Erro ao consultar usuário:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível consultar os dados do usuário.'
            });
        }
    });
   
    // ATUALIZAR PERFIL DO CIDADÃO
    router.put('/me', authMiddleware, async (req, res) => {
        try {
            const {
                name,
                phone,
                birth_date,
                profile_photo
            } = req.body;

            if (
                name !== undefined &&
                (typeof name !== 'string' || !name.trim())
            ) {
                return res.status(400).json({
                    erro: 'O nome não pode ficar vazio.'
                });
            }

            if (
                birth_date !== undefined &&
                birth_date !== null &&
                birth_date !== '' &&
                !/^\d{4}-\d{2}-\d{2}$/.test(birth_date)
            ) {
                return res.status(400).json({
                    erro: 'Informe a data no formato AAAA-MM-DD.'
                });
            }

            const result = await db.query(
                `UPDATE users
                 SET name = COALESCE($2, name),
                     phone = COALESCE($3, phone),
                     birth_date = COALESCE($4, birth_date),
                     profile_photo = COALESCE($5, profile_photo),
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = $1
                 RETURNING id, name, email, username, phone,
                           birth_date, profile_photo, role, status`,
                [
                    req.user.id,
                    name === undefined ? null : name.trim(),
                    phone === undefined ? null : phone,
                    birth_date === undefined || birth_date === ''
                        ? null : birth_date,
                    profile_photo === undefined ? null : profile_photo
                ]
            );

            if (result.rowCount === 0) {
                return res.status(404).json({
                    erro: 'Usuário não encontrado.'
                });
            }

            return res.json({
                mensagem: 'Perfil atualizado com sucesso.',
                usuario: result.rows[0]
            });
        } catch (error) {
            console.error('Erro ao atualizar perfil:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível atualizar o perfil.'
            });
        }
    });

    // CONSULTAR PERFIL MEDICO
    router.get('/medical-profile', authMiddleware, async (req, res) => {
        try {
            const result = await db.query(
                `SELECT
                    id, user_id, blood_type, allergies,
                    medications, medical_conditions, observations,
                    created_at, updated_at
                 FROM medical_profiles
                 WHERE user_id = $1
                 LIMIT 1`,
                [req.user.id]
            );

            return res.json({
                perfil_medico: result.rows[0] || null
            });

        } catch (error) {
            console.error('Erro ao consultar perfil médico:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível consultar o perfil médico.'
            });
        }
    });

    // CADASTRAR OU ATUALIZAR PERFIL MEDICO
    router.put('/medical-profile', authMiddleware, async (req, res) => {
        try {
            const {
                blood_type,
                allergies,
                medications,
                medical_conditions,
                observations
            } = req.body;

            const result = await db.query(
                `INSERT INTO medical_profiles (
                    user_id,
                    blood_type,
                    allergies,
                    medications,
                    medical_conditions,
                    observations
                )
                VALUES ($1, $2, $3, $4, $5, $6)

                ON CONFLICT (user_id)
                DO UPDATE SET
                    blood_type = EXCLUDED.blood_type,
                    allergies = EXCLUDED.allergies,
                    medications = EXCLUDED.medications,
                    medical_conditions = EXCLUDED.medical_conditions,
                    observations = EXCLUDED.observations,
                    updated_at = CURRENT_TIMESTAMP

                RETURNING *`,
                [
                    req.user.id,
                    blood_type ?? null,
                    allergies ?? null,
                    medications ?? null,
                    medical_conditions ?? null,
                    observations ?? null
                ]
            );

            return res.json({
                mensagem: 'Perfil médico salvo com sucesso.',
                perfil_medico: result.rows[0]
            });

        } catch (error) {
            console.error('Erro ao salvar perfil médico:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível salvar o perfil médico.'
            });
        }
    });


    // LISTAR CONTATOS DE EMERGENCIA
    router.get('/emergency-contacts', authMiddleware, async (req, res) => {
        try {
            const result = await db.query(
                `SELECT id, name, phone, relationship, created_at
                 FROM emergency_contacts
                 WHERE user_id = $1
                 ORDER BY created_at DESC`,
                [req.user.id]
            );

            return res.json({
                contatos: result.rows
            });

        } catch (error) {
            console.error('Erro ao listar contatos:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível listar os contatos.'
            });
        }
    });

    // CADASTRAR CONTATO DE EMERGENCIA
    router.post('/emergency-contacts', authMiddleware, async (req, res) => {
        try {
            const { name, phone, relationship } = req.body;

            if (!name || !phone) {
                return res.status(400).json({
                    erro: 'Nome e telefone são obrigatórios.'
                });
            }

            const result = await db.query(
                `INSERT INTO emergency_contacts
                    (user_id, name, phone, relationship)
                 VALUES ($1, $2, $3, $4)
                 RETURNING id, name, phone, relationship, created_at`,
                [
                    req.user.id,
                    name.trim(),
                    phone.trim(),
                    relationship?.trim() || null
                ]
            );

            return res.status(201).json({
                mensagem: 'Contato cadastrado com sucesso.',
                contato: result.rows[0]
            });

        } catch (error) {
            console.error('Erro ao cadastrar contato:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível cadastrar o contato.'
            });
        }
    });

    // EXCLUIR CONTATO DE EMERGENCIA
    router.delete('/emergency-contacts/:id', authMiddleware, async (req, res) => {
        try {
            const { id } = req.params;

            const result = await db.query(
                `DELETE FROM emergency_contacts
                 WHERE id = $1 AND user_id = $2
                 RETURNING id`,
                [id, req.user.id]
            );

            if (result.rowCount === 0) {
                return res.status(404).json({
                    erro: 'Contato não encontrado.'
                });
            }

            return res.json({
                mensagem: 'Contato excluído com sucesso.'
            });

        } catch (error) {
            console.error('Erro ao excluir contato:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível excluir o contato.'
            });
        }
    });

    // EDITAR CONTATO DE EMERGENCIA
    router.put('/emergency-contacts/:id', authMiddleware, async (req, res) => {
        try {
            const { id } = req.params;
            const { name, phone, relationship } = req.body;

            if (!name || !phone) {
                return res.status(400).json({
                    erro: 'Nome e telefone são obrigatórios.'
                });
            }

            const result = await db.query(
                `UPDATE emergency_contacts
                 SET name = $1,
                     phone = $2,
                     relationship = $3
                 WHERE id = $4 AND user_id = $5
                 RETURNING id, name, phone, relationship, created_at`,
                [
                    name.trim(),
                    phone.trim(),
                    relationship?.trim() || null,
                    id,
                    req.user.id
                ]
            );

            if (result.rowCount === 0) {
                return res.status(404).json({
                    erro: 'Contato não encontrado.'
                });
            }

            return res.json({
                mensagem: 'Contato atualizado com sucesso.',
                contato: result.rows[0]
            });

        } catch (error) {
            console.error('Erro ao editar contato:', error.message);

            return res.status(500).json({
                erro: 'Não foi possível atualizar o contato.'
            });
        }
    });



    return router;
    

};
