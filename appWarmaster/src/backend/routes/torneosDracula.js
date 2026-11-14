import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import cloudinary from 'cloudinary'
import crypto from 'crypto';
import { pool, executeCrossTransaction } from '../config/bd.js';
import { enviarInvitarJugador }  from '../utils/emailInvitarTorneoInd.js';
import { enviarInvitacionOrganizadorNoRegistrado, enviarInvitacionOrganizadorRegistrado } from '../utils/emailInvitarOrganizador.js'; 
import  { emailTorneo }  from '../utils/emailComunicaciones.js';
import { verificarToken, verificarOrganizadorTorneo } from '../middleware/auth.js';
import { 
  validarFecha,
  validarCamposRequeridos,
  errorResponse,
  successResponse,
  manejarErrorDB,
  paginar
} from '../utils/helpers.js';

const router = express.Router(); 


// =====CONFIGURACIÓN DE MULTER PARA SUBIDA DE PDF=====

const storage = multer.memoryStorage();

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 16 * 1024 * 1024 // 16MB máximo
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Solo se permiten archivos PDF'), false);
    }
  }
});

const uploadMultiple = multer({
  storage: storage,
  limits: {
    fileSize: 16 * 1024 * 1024 // 16MB máximo
  },
  fileFilter: (req, file, cb) => {
    // ⬅️ ACTUALIZADO: Aceptar tanto PDFs como imágenes
    if (file.fieldname === 'bases_pdf') {
      if (file.mimetype === 'application/pdf') {
        cb(null, true);
      } else {
        cb(new Error('Solo se permiten archivos PDF para las bases'), false);
      }
    } else if (file.fieldname === 'imagen_cartel') {
      const tiposPermitidos = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
      if (tiposPermitidos.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Solo se permiten imágenes (JPG, PNG, GIF, WEBP) para el cartel'), false);
      }
    } else {
      cb(new Error('Campo de archivo no reconocido'), false);
    }
  }
});

// ======CONFIGURACION CLOUDINARY========

cloudinary.v2.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

//==============================
//RUTAS TORNEOS DRACULAS AMERICA
//==============================

//=====OBTENER TORNEOS CON PAGINACIÓN=====

router.get('/obtenerTorneos', async (req, res) => {
  try {
    console.log('📥 GET /api/torneosDracula/obtenerTorneos');
    
    const { page = 1, limit = 10, buscar = '' } = req.query;
    const { limit: limitNum, offset } = paginar(page, limit);
    
    let userId = 0;
    const authHeader = req.headers['authorization'];
    if (authHeader) {
      const token = authHeader.split(' ')[1];
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userId = decoded.userId;
      } catch (err) {
        console.error('ℹ️ Sin autenticación o token inválido', err);
      }
    }
    
    let whereClause = 'WHERE ts.sistema = "DRACULA"';
    let queryParams = [userId, userId];
    
    if (buscar.trim()) {
      whereClause += ' AND (ts.nombre_torneo LIKE ? OR ts.ubicacion LIKE ?)';
      const searchTerm = `%${buscar}%`;
      queryParams.push(searchTerm, searchTerm);
    }

    queryParams.push(parseInt(limitNum), parseInt(offset));
    
    const [torneos] = await pool.query(`
      SELECT 
        ts.id,
        ts.nombre_torneo,
        ts.sistema,
        ts.tipo_torneo,
        ts.rondas_max,
        ts.ronda_actual,
        ts.fecha_inicio,
        ts.fecha_fin,
        ts.ubicacion,
        ts.imagen_url,
        ts.puntos_banda,
        ts.participantes_max,
        ts.estado,
        ts.bases_nombre,
        ts.base_tamaño,
        ts.created_by,
        ts.created_at,
        u.nombre as creador_nombre,
        u.apellidos as creador_apellidos,
        u.club as creador_club,
        COUNT(DISTINCT jtd.id) as total_participantes,
        MAX(CASE WHEN jtd.jugador_id = ? THEN 1 ELSE 0 END) as usuario_inscrito,
        MAX(CASE WHEN co.usuario_id = ? THEN 1 ELSE 0 END) as es_coorganizador
      FROM torneos_sistemas ts 
      LEFT JOIN usuarios u ON ts.created_by = u.id 
      LEFT JOIN jugador_torneo_dracula jtd ON ts.id = jtd.torneo_id
      LEFT JOIN organizadores_torneos co ON ts.id = co.torneo_id
      ${whereClause}
      GROUP BY ts.id
      ORDER BY ts.created_at DESC
      LIMIT ? OFFSET ?
    `, queryParams);
    
    // Query para contar total
    let countParams = [];
    let countWhereClause = 'WHERE ts.sistema = "DRACULA"';
    
    if (buscar.trim()) {
      countWhereClause += ' AND (ts.nombre_torneo LIKE ? OR ts.ubicacion LIKE ?)';
      const searchTerm = `%${buscar}%`;
      countParams = [searchTerm, searchTerm];
    }
    
    const [totalRows] = await pool.execute(`
      SELECT COUNT(DISTINCT ts.id) as total
      FROM torneos_sistemas ts 
      ${countWhereClause}
    `, countParams);
    
    const total = totalRows[0].total;
    const totalPages = Math.ceil(total / limitNum);
    
    res.json(
      successResponse('Torneos obtenidos exitosamente', {
        torneosDracula: torneos,
        paginacion: {
          paginaActual: parseInt(page),
          totalPaginas: totalPages,
          totalRegistros: total,
          registrosPorPagina: limitNum
        }
      })
    );
    
  } catch (error) {
    console.error('❌ Error al obtener torneos Dracula:', error);
    res.status(500).json(errorResponse('Error interno del servidor'));
  }
});

//=====OBTENER TORNEO ESPECIFICO=====

router.get('/torneo/:torneoId', async (req, res) => {
  try {
    const { torneoId } = req.params;
    
    console.log(`📖 GET /torneo/${torneoId}`);
    
    let userId = 0;
    const authHeader = req.headers['authorization'];
    if (authHeader) {
      const token = authHeader.split(' ')[1];
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userId = decoded.userId;
      } catch (err) {
        console.error('ℹ️ Sin autenticación', err);
      }
    }

    const [torneos] = await pool.execute(`
      SELECT 
        ts.id,
        ts.sistema,
        ts.nombre_torneo,
        ts.tipo_torneo,
        ts.rondas_max,
        ts.ronda_actual,
        ts.fecha_inicio,
        ts.fecha_fin,
        ts.ubicacion,
        ts.imagen_url,
        ts.puntos_banda,
        ts.participantes_max,
        ts.estado,
        ts.listas_ocultas_saga,
        (COALESCE(ts.listas_ocultas_saga, 1) = 0) AS listas_visibles,
        ts.bases_nombre,
        ts.base_tamaño,
        ts.created_by,
        ts.created_at,
        u.nombre as creador_nombre,
        u.apellidos as creador_apellidos,
        u.email as creador_email,
        u.club as creador_club,
        COUNT(DISTINCT CASE WHEN ts.tipo_torneo = 'Individual' THEN jtd.id ELSE NULL END) as total_participantes,
        MAX(CASE WHEN jtd.jugador_id = ? THEN 1 ELSE 0 END) as usuario_inscrito,
        MAX(CASE WHEN co.usuario_id = ? THEN 1 ELSE 0 END) as es_coorganizador
      FROM torneos_sistemas ts 
      LEFT JOIN usuarios u ON ts.created_by = u.id 
      LEFT JOIN jugador_torneo_dracula jtd ON ts.id = jtd.torneo_id
      LEFT JOIN organizadores_torneos co ON ts.id = co.torneo_id
      WHERE ts.id = ? AND ts.sistema="DRACULA"
      GROUP BY ts.id
    `, [userId, userId, torneoId]);
    
    if (torneos.length === 0) {
      return res.status(404).json(
        errorResponse('Torneo no encontrado')
      );
    }
    
    const torneo = torneos[0];
    
    res.json(
      successResponse('Torneo obtenido exitosamente', {
        torneo: torneo
      })
    );
    
  } catch (error) {
    console.error('❌ Error al obtener torneo:', error);
    res.status(500).json(errorResponse('Error interno del servidor'));
  }
});


// ============================================================
// DRÁCULA: MESAS DE 2 A 4 JUGADORES Y PUNTUACIÓN
// ============================================================
//
// Por mesa, cada jugador:
//   - Puntos de Victoria (PV): los que hace durante la partida.
//   - Puntos de Ronda (PR) por resultado: más PV de la mesa → 5 · empate en cabeza → 2 · perder → 1
//   - PR por condiciones de victoria:
//       Tesorero (+15 PV) +1 · Asesino +1 · Agenda +1
//       Mata Líderes: +1 por cada líder rival eliminado (en multijugador pueden ser varios)
//       Especiales y Misión secundaria: los PR que dé cada una (variables)
//       El mejor (última partida en la mesa 1) +3 · Pintado +2
// ============================================================

const PR_RESULTADO_DRACULA = { gana: 5, empata: 2, pierde: 1 };

// BYE: cuenta como victoria de la ronda
const PR_BYE_DRACULA = 5;
const PV_BYE_DRACULA = 0;

// Posiciones ocupadas de una partida: [1, 2], [1, 2, 3] o [1, 2, 3, 4] ([1] si es BYE)
const posicionesPartidaDracula = (p) =>
  [1, 2, 3, 4].filter(n => n === 1 || !!p[`jugador${n}_id`]);

const entero = (v) => Math.max(0, parseInt(v, 10) || 0);
const marcado = (v) => v === true || v === 1 || v === '1' || v === 'true';

/**
 * PR y nº de condiciones a partir del detalle de condiciones de un jugador.
 * condiciones = { tesorero, asesino, agenda, lideres, especiales, secundaria, el_mejor, pintado }
 */
const puntosCondicionesDracula = (c = {}) => {
  const lideres = entero(c.lideres);
  const especiales = entero(c.especiales);
  const secundaria = entero(c.secundaria);

  const puntos =
    (marcado(c.tesorero) ? 1 : 0) +
    (marcado(c.asesino) ? 1 : 0) +
    (marcado(c.agenda) ? 1 : 0) +
    lideres +
    especiales +
    secundaria +
    (marcado(c.el_mejor) ? 3 : 0) +
    (marcado(c.pintado) ? 2 : 0);

  const cumplidas =
    [c.tesorero, c.asesino, c.agenda, c.el_mejor, c.pintado].filter(marcado).length +
    [lideres, especiales, secundaria].filter(v => v > 0).length;

  return { puntos, cumplidas };
};

// Gana / empata / pierde de cada jugador según los PV de la mesa
const balancePorPV = (posiciones, pv) => {
  const maximo = Math.max(...posiciones.map(n => pv[n] || 0));
  const enCabeza = posiciones.filter(n => (pv[n] || 0) === maximo);
  const balance = {};
  posiciones.forEach(n => {
    const arriba = enCabeza.includes(n);
    balance[n] = {
      gana: arriba && enCabeza.length === 1 ? 1 : 0,
      empata: arriba && enCabeza.length > 1 ? 1 : 0,
      pierde: arriba ? 0 : 1
    };
  });
  const resultado = enCabeza.length === 1 ? `victoria_j${enCabeza[0]}` : 'empate';
  return { balance, resultado };
};

/**
 * Resultado completo de una mesa.
 * Devuelve { resultado, puntosRonda: {n: PR}, objetivos: {n: nº condiciones} }
 */
const calcularResultadoDracula = (posiciones, pv, condiciones) => {
  const { balance, resultado } = balancePorPV(posiciones, pv);
  const puntosRonda = {}, objetivos = {};

  posiciones.forEach(n => {
    const b = balance[n];
    const porResultado = b.gana ? PR_RESULTADO_DRACULA.gana : b.empata ? PR_RESULTADO_DRACULA.empata : PR_RESULTADO_DRACULA.pierde;
    // Tesorero es automático: más de 15 PV en la partida
    const { puntos, cumplidas } = puntosCondicionesDracula({ ...(condiciones[n] || {}), tesorero: (pv[n] || 0) > 15 });
    puntosRonda[n] = porResultado + puntos;
    objetivos[n] = cumplidas;
  });

  return { resultado, puntosRonda, objetivos };
};

// Ganada / empatada / perdida para la clasificación (a partir de lo guardado en la partida)
const balancePartidaDracula = (p, posiciones, esBye) => {
  if (esBye) return { 1: { gana: 1, empata: 0, pierde: 0 } };
  const pv = {};
  posiciones.forEach(n => { pv[n] = Number(p[`puntos_victoria_j${n}`]) || 0; });
  return balancePorPV(posiciones, pv).balance;
};

// =====CREAR NUEVO TORNEO=====

router.post('/creandoTorneo', verificarToken,uploadMultiple.fields([
    { name: 'bases_pdf', maxCount: 1 },
    { name: 'imagen_cartel', maxCount: 1 }
]), async (req, res) => {
  try {
    
    const { 
      nombre_torneo, 
      tipo_torneo = 'Individual',
      rondas_max: rondas_max_raw,
      fecha_inicio, 
      fecha_fin, 
      ubicacion,
      puntos_banda: puntos_banda_raw,
      participantes_max: participantes_max_raw,
      estado = 'pendiente',
      organizadores_emails: organizadores_raw
    } = req.body;

    const rondas_max = parseInt(rondas_max_raw);
    const puntos_banda = parseInt(puntos_banda_raw);
    const participantes_max = parseInt(participantes_max_raw);

    let organizadores_emails = [];
    if (organizadores_raw) {
      if(typeof organizadores_raw === 'string') {
          try {
            organizadores_emails = JSON.parse(organizadores_raw)
          }catch (e) {
            organizadores_emails = organizadores_raw.split(', ').map(e => e.trim()).filter(e => e);
          }
      } else if (Array.isArray(organizadores_raw)) {
        organizadores_emails = organizadores_raw;
      }
    } 

    const camposFaltantes = validarCamposRequeridos(req.body, [
      'nombre_torneo',
      'rondas_max', 
      'fecha_inicio',
      'puntos_banda',
      'participantes_max'
    ]);
    
    if (camposFaltantes.length > 0) {
      return res.status(400).json(
        errorResponse(`Campos requeridos faltantes: ${camposFaltantes.join(', ')}`)
      );
    }

    if (rondas_max < 3 || rondas_max > 5) {
      return res.status(400).json(
        errorResponse('El número de rondas debe estar entre 3 y 5')
      );
    }

    if (puntos_banda < 50 || puntos_banda > 200) {
      return res.status(400).json(
        errorResponse('Los puntos de banda deben estar entre 50 y 200')
      );
    }

    if (participantes_max < 4 || participantes_max > 100) {
      return res.status(400).json(
        errorResponse('El número de participantes debe estar entre 4 y 100')
      );
    }
    
    if (!validarFecha(fecha_inicio)) {
      return res.status(400).json(
        errorResponse('La fecha de inicio no puede ser en el pasado')
      );
    }
    
    if (fecha_fin && new Date(fecha_fin) <= new Date(fecha_inicio)) {
      return res.status(400).json(
        errorResponse('La fecha de fin debe ser posterior a la fecha de inicio')
      );
    }

    if (organizadores_emails.length > 5) {
      return res.status(400).json(
        errorResponse('Máximo 5 organizadores adicionales permitidos')
      );
    }

    const [usuarios] = await pool.execute(
      'SELECT rol, nombre, apellidos FROM usuarios WHERE id = ?',
      [req.usuario.userId]
    );

    let rolActualizado = usuarios[0].rol;
    const creadorNombre = `${usuarios[0].nombre} ${usuarios[0].apellidos}`;

    if (usuarios[0].rol !== 'organizador') {
      await pool.execute(
        'UPDATE usuarios SET rol = ? WHERE id = ?',
        ['organizador', req.usuario.userId]
      );
      rolActualizado = 'organizador';
    }
    
    let basesPdf = null
    let basesNombre = null;
    let baseTamaño = null;
    
    if (req.files && req.files['bases_pdf']) {
      const pdfFile = req.files['bases_pdf'][0];
      basesPdf = pdfFile.buffer;
      basesNombre = pdfFile.originalname;
      baseTamaño = pdfFile.size;
      console.log(`📄 PDF recibido: ${basesNombre} (${baseTamaño} bytes)`);
    }

    let imagenUrl = null;

        if (req.files && req.files['imagen_cartel']) {
          const imagenFile = req.files['imagen_cartel'][0];
          
          try {
            // Convertir buffer a base64
            const b64 = Buffer.from(imagenFile.buffer).toString('base64');
            const dataURI = `data:${imagenFile.mimetype};base64,${b64}`;
            
            // Subir a Cloudinary
            const resultado = await cloudinary.v2.uploader.upload(dataURI, {
              folder: 'torneos_dracula',
              resource_type: 'auto',
              public_id: `torneo_${Date.now()}` // nombre único
            });
            
            imagenUrl = resultado.secure_url;
          } catch (cloudinaryError) {
            console.error('❌ Error al subir a Cloudinary:', cloudinaryError);
            // No bloquear la creación del torneo si falla Cloudinary
            // pero podrías retornar error si lo consideras crítico
          }
        }

    const [resultado] = await pool.execute(
      `INSERT INTO torneos_sistemas 
       (nombre_torneo, 
        sistema,
        tipo_torneo,
        num_jugadores_equipo,
        rondas_max, 
        fecha_inicio, 
        fecha_fin, 
        ubicacion,
        imagen_url,
        puntos_banda,
        puntos_ejercito, 
        participantes_max, 
        equipos_max,
        estado, 
        partida_ronda_1,
        partida_ronda_2,
        partida_ronda_3,
        partida_ronda_4,
        partida_ronda_5,
        bases_torneo, 
        bases_nombre, 
        base_tamaño, 
        created_by) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nombre_torneo, 
        'DRACULA',
        tipo_torneo,
        null,
        rondas_max, 
        fecha_inicio, 
        fecha_fin || null, 
        ubicacion || null, 
        imagenUrl,
        puntos_banda,
        0,
        participantes_max,
        0,
        estado,
        'partida estandar',
        'partida estandar',
        'partida estandar',
        'partida estandar',
        'partida estandar',
        basesPdf,
        basesNombre,
        baseTamaño,
        req.usuario.userId
      ]
    );

    const torneoId = resultado.insertId;

    //INSERTAR A LOS ORGANIZADORES DEL TORNEO EN SU BD.
    await pool.execute(
      `INSERT INTO organizadores_torneos (torneo_id, usuario_id) VALUES (?, ?)`,
      [torneoId, req.usuario.userId]
    )

    let organizadoresRegistrados = []
    let organizadoresNoRegistrados = []

    if(organizadores_emails.length > 0){

      for (const email of organizadores_emails) {
        const emailLower = email.toLowerCase().trim();

        // Verificar si el usuario ya existe
        const [usuarioExistente] = await pool.execute(
          'SELECT id, nombre, apellidos, email, estado_cuenta FROM usuarios WHERE LOWER(email) = ?',
          [emailLower]
        );

        if (usuarioExistente.length > 0) {
          const usuario = usuarioExistente[0];

          const [yaEsOrganizador] = await pool.execute (
            'SELECT id FROM organizadores_torneos WHERE torneo_id = ? AND  usuario_id = ?',
            [torneoId, usuario.id]
          )

          if(yaEsOrganizador.length === 0){
              await pool.execute(
                'INSERT INTO organizadores_torneos (torneo_id, usuario_id) VALUES (?, ?)',
                [torneoId, usuario.id]
              );

              if (usuario.estado_cuenta === 'activo') {
                await pool.execute(
                  `UPDATE usuarios SET rol = 'organizador' WHERE id = ? AND rol != 'organizador'`,
                  [usuario.id]
                );

              organizadoresRegistrados.push ({
                  email: usuario.email,
                  nombre: `${usuario.nombre} ${usuario.apellidos }`,
                  estado: usuario.estado_cuenta
              })
            }  else {
                  organizadoresNoRegistrados.push({
                  email: usuario.email
                });
            }
          }
      } else {

          try {
            // Crear usuario pendiente
            const [nuevoUsuario] = await pool.execute(
              `INSERT INTO usuarios (email, nombre, apellidos, password, estado_cuenta, rol) VALUES (?, ?, ?, ?, 'pendiente_registro', 'organizador')`,
              [emailLower, 'Pendiente', 'de Registro', crypto.randomBytes(32).toString('hex')]
            );

            const usuarioId = nuevoUsuario.insertId;

            // Añadir como organizador del torneo
            await pool.execute(
              'INSERT INTO organizadores_torneos (torneo_id, usuario_id) VALUES (?, ?)',
              [torneoId, usuarioId]
            );

            organizadoresNoRegistrados.push({
              email: emailLower,
              usuarioId: usuarioId
            });

          } catch (dbError) {
            console.error(`  ❌ Error creando usuario pendiente para ${emailLower}:`, dbError);
          }
        }
      }

    // ✅ ENVIAR EMAILS
      if (organizadoresRegistrados.length > 0 || organizadoresNoRegistrados.length > 0) {

        // Enviar emails a organizadores activos
        for (const org of organizadoresRegistrados) {
          try {
            await enviarInvitacionOrganizadorRegistrado({
              destinatario: org.email,
              nombreDestinatario: org.nombre,
              creadorNombre,
              nombreTorneo: nombre_torneo,
              fechaInicio: fecha_inicio,
              fechaFin: fecha_fin,
              ubicacion,
              tipoTorneo: tipo_torneo,
              rondasMax: rondas_max,
              sistema: 'DRACULA'
            });
          } catch (emailError) {
            console.error(`  ❌ Error enviando email a ${org.email}:`, emailError.message);
          }
        }

        // Enviar emails a organizadores pendientes
        for (const org of organizadoresNoRegistrados) {
          try {
            await enviarInvitacionOrganizadorNoRegistrado({
              destinatario: org.email,
              creadorNombre,
              nombreTorneo: nombre_torneo,
              fechaInicio: fecha_inicio,
              fechaFin: fecha_fin,
              ubicacion,
              tipoTorneo: tipo_torneo,
              rondasMax: rondas_max,
              sistema: 'DRACULA'
            });
          } catch (emailError) {
            console.error(`  ❌ Error enviando email a ${org.email}:`, emailError.message);
          }
        }
      }
    }
    
    res.status(201).json(
      successResponse('Torneo creado exitosamente', {
        torneoId: resultado.insertId,
        nombre_torneo,
        tipo_torneo,
        ubicacion: ubicacion || null,
        imagen_url: imagenUrl,
        tiene_bases_pdf: !!basesPdf,
        created_by: req.usuario.userId,
        organizadores: {
          activos: organizadoresRegistrados.length,
          pendientes: organizadoresNoRegistrados.length,
          emails_enviados: organizadoresRegistrados.length + organizadoresNoRegistrados.length
        }
      })
    );
  
  } catch (error) {
    console.error('❌ Error al crear torneo:', error);
    
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json(
          errorResponse('El archivo PDF excede el tamaño máximo de 16MB')
        );
      }
      return res.status(400).json(errorResponse(error.message));
    }
    
    if (error.message === 'Solo se permiten archivos PDF') {
      return res.status(400).json(errorResponse(error.message));
    }

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json(
        errorResponse('Ya existe un torneo con esa época')
      );
    }
    
    const mensaje = manejarErrorDB(error);
    res.status(500).json(errorResponse(mensaje));
  }
});

// ======ACTUALIZAR TORNEO=====

router.put('/:torneoId/actualizarTorneo', verificarToken, verificarOrganizadorTorneo, uploadMultiple.fields([
    { name: 'bases_pdf', maxCount: 1 },
    { name: 'imagen_cartel', maxCount: 1 }
]), async (req, res) => {
  try {
    const { torneoId } = req.params;
    
    const { 
      nombre_torneo, 
      rondas_max,
      ronda_actual,
      fecha_inicio, 
      fecha_fin, 
      ubicacion,
      puntos_banda: puntos_banda_body,
      puntos_ejercito,          // compatibilidad: el formulario antiguo lo mandaba con este nombre
      participantes_max,
      estado,
      eliminar_pdf,
      eliminar_imagen  // ⬅️ NUEVO
    } = req.body;

    // En Dracula los puntos del torneo son puntos_banda
    const puntos_banda = puntos_banda_body ?? puntos_ejercito;
        
    // ⬅️ TAMBIÉN TRAER imagen_url actual para poder eliminarla de Cloudinary
    const [torneoExistente] = await pool.execute(
      'SELECT created_by, imagen_url FROM torneos_sistemas WHERE id = ?',
      [torneoId]
    );
    
    if (torneoExistente.length === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }
    
    // Validaciones
    if (rondas_max && (rondas_max < 3 || rondas_max > 5)) {
      return res.status(400).json(
        errorResponse('El número de rondas debe estar entre 3 y 5')
      );
    }

    if (puntos_banda && (puntos_banda < 50 || puntos_banda > 200)) {
      return res.status(400).json(
        errorResponse('Los puntos de banda deben estar entre 50 y 200')
      );
    }

    if (participantes_max && (participantes_max < 4 || participantes_max > 100)) {
      return res.status(400).json(
        errorResponse('El número de participantes debe estar entre 4 y 100')
      );
    }
    
    if (fecha_inicio && !validarFecha(fecha_inicio)) {
      return res.status(400).json(
        errorResponse('La fecha de inicio no puede ser en el pasado')
      );
    }
    
    if (fecha_fin && fecha_inicio && new Date(fecha_fin) < new Date(fecha_inicio)) {
      return res.status(400).json(
        errorResponse('La fecha de fin debe ser posterior o igual a la fecha de inicio')
      );
    }

    if (estado && !['pendiente', 'en_curso', 'finalizado'].includes(estado)) {
      return res.status(400).json(
        errorResponse('Estado inválido. Debe ser: pendiente, en_curso o finalizado')
      );
    }
    
    const camposActualizar = [];
    const valores = [];
    
    // Campos básicos
    if (nombre_torneo !== undefined) {
      camposActualizar.push('nombre_torneo = ?');
      valores.push(nombre_torneo);
    }

    if (rondas_max !== undefined) {
      camposActualizar.push('rondas_max = ?');
      valores.push(rondas_max);
    }

    if (ronda_actual !== undefined) {
      camposActualizar.push('ronda_actual = ?');
      valores.push(ronda_actual);
    }
    
    if (fecha_inicio !== undefined) {
      camposActualizar.push('fecha_inicio = ?');
      valores.push(fecha_inicio);
    }

    if (fecha_fin !== undefined) {
      camposActualizar.push('fecha_fin = ?');
      valores.push(fecha_fin);
    }
    
    if (ubicacion !== undefined) {
      camposActualizar.push('ubicacion = ?');
      valores.push(ubicacion || null);
    }

    // ========================================
    // MANEJAR IMAGEN DEL CARTEL
    // ========================================
    let imagenActualizada = false;
    let imagenEliminada = false;

    // Si se sube una nueva imagen
    if (req.files && req.files['imagen_cartel']) {
      const imagenFile = req.files['imagen_cartel'][0];
      
      try {
        console.log('📤 Subiendo nueva imagen a Cloudinary...');
        console.log('   Archivo:', imagenFile.originalname);
        console.log('   Tamaño:', (imagenFile.size / 1024).toFixed(2), 'KB');
        
        // Convertir buffer a base64
        const b64 = Buffer.from(imagenFile.buffer).toString('base64');
        const dataURI = `data:${imagenFile.mimetype};base64,${b64}`;
        
        // Subir a Cloudinary
        const resultado = await cloudinary.v2.uploader.upload(dataURI, {
          folder: 'torneos_dracula',
          resource_type: 'auto',
          public_id: `torneo_${torneoId}_${Date.now()}`
        });
        
        // Eliminar imagen anterior de Cloudinary si existe
        if (torneoExistente[0].imagen_url) {
          try {
            // Extraer public_id de la URL
            const urlParts = torneoExistente[0].imagen_url.split('/');
            const publicIdWithExt = urlParts.slice(-2).join('/');
            const publicId = publicIdWithExt.replace(/\.[^/.]+$/, "");
            
            await cloudinary.v2.uploader.destroy(publicId);
            console.log('🗑️ Imagen anterior eliminada de Cloudinary');
          } catch (deleteError) {
            console.warn('⚠️ No se pudo eliminar imagen anterior:', deleteError.message);
          }
        }
        
        camposActualizar.push('imagen_url = ?');
        valores.push(resultado.secure_url);
        imagenActualizada = true;
        
        console.log('✅ Nueva imagen subida:', resultado.secure_url);
        
      } catch (cloudinaryError) {
        console.error('❌ Error al subir imagen a Cloudinary:', cloudinaryError);
        return res.status(500).json(
          errorResponse('Error al subir la imagen a Cloudinary: ' + cloudinaryError.message)
        );
      }
    }
    // Si se solicita eliminar la imagen existente
    else if (eliminar_imagen === 'true' || eliminar_imagen === true) {
      if (torneoExistente[0].imagen_url) {
        try {
          // Extraer public_id de la URL
          const urlParts = torneoExistente[0].imagen_url.split('/');
          const publicIdWithExt = urlParts.slice(-2).join('/');
          const publicId = publicIdWithExt.replace(/\.[^/.]+$/, "");
          
          await cloudinary.v2.uploader.destroy(publicId);
          console.log('🗑️ Imagen eliminada de Cloudinary');
        } catch (deleteError) {
          console.warn('⚠️ No se pudo eliminar imagen de Cloudinary:', deleteError.message);
        }
      }
      
      camposActualizar.push('imagen_url = NULL');
      imagenEliminada = true;
      console.log('🗑️ Eliminando referencia de imagen en BD');
    }
    
    // Campos de puntuación
    if (puntos_banda !== undefined && puntos_banda !== '') {
      camposActualizar.push('puntos_banda = ?');
      valores.push(puntos_banda);
    }

    if (participantes_max !== undefined) {
      camposActualizar.push('participantes_max = ?');
      valores.push(participantes_max);
    }

    if (estado !== undefined) {
      camposActualizar.push('estado = ?');
      valores.push(estado);
    }
    
    // ========================================
    // MANEJAR PDF DE BASES
    // ========================================
    let pdfActualizado = false;
    let pdfEliminado = false;

    // Si se sube un nuevo PDF - ⬅️ CAMBIO: usar req.files en lugar de req.file
    if (req.files && req.files['bases_pdf']) {
      const pdfFile = req.files['bases_pdf'][0];
      
      camposActualizar.push('bases_torneo = ?');
      valores.push(pdfFile.buffer);
      
      camposActualizar.push('bases_nombre = ?');
      valores.push(pdfFile.originalname);
      
      camposActualizar.push('base_tamaño = ?');
      valores.push(pdfFile.size);
      
      pdfActualizado = true;
      console.log('📄 Nuevo PDF recibido:', pdfFile.originalname);
    }
    // Si se solicita eliminar el PDF existente
    else if (eliminar_pdf === 'true' || eliminar_pdf === true) {
      camposActualizar.push('bases_torneo = NULL');
      camposActualizar.push('bases_nombre = NULL');
      camposActualizar.push('base_tamaño = NULL');
      pdfEliminado = true;
      console.log('🗑️ Eliminando PDF existente');
    }
    
    // ========================================
    // EJECUTAR UPDATE SI HAY CAMBIOS
    // ========================================
    if (camposActualizar.length > 0) {
      valores.push(torneoId);
      
      const query = `UPDATE torneos_sistemas SET ${camposActualizar.join(', ')} WHERE id = ?`;
      
      console.log('📝 Ejecutando UPDATE con', camposActualizar.length, 'campos');
      
      await pool.execute(query, valores);
      
      console.log('✅ Torneo actualizado correctamente');
    } else {
      console.log('ℹ️ No hay cambios para actualizar');
    }
    
    // ========================================
    // RESPUESTA
    // ========================================
    res.json(
      successResponse('Torneo actualizado exitosamente', {
        torneoId: parseInt(torneoId),
        cambios: {
          ubicacion: ubicacion !== undefined,
          imagen_actualizada: imagenActualizada,
          imagen_eliminada: imagenEliminada,
          pdf_actualizado: pdfActualizado,
          pdf_eliminado: pdfEliminado,
          total_campos: camposActualizar.length
        }
      })
    );
    
  } catch (error) {
    console.error('❌ Error al actualizar torneo:', error);
    console.error('Stack:', error.stack);
    
    // Manejo de errores de Multer
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json(
          errorResponse('Uno de los archivos excede el tamaño máximo de 16MB')
        );
      }
      return res.status(400).json(errorResponse(error.message));
    }
    
    // Errores de validación de archivos
    if (error.message && error.message.includes('Solo se permiten')) {
      return res.status(400).json(errorResponse(error.message));
    }

    // Error de duplicado
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json(
        errorResponse('Ya existe un torneo con ese nombre')
      );
    }
    
    // Error genérico
    const mensaje = manejarErrorDB(error);
    res.status(500).json(errorResponse(mensaje));
  }
});

// ===== OBTENER ORGANIZADORES DEL TORNEO =====

router.get('/:torneoId/organizadores', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId } = req.params;

    // Verificar que el torneo existe y obtener el creador
    const [torneo] = await pool.execute(
      'SELECT id, created_by FROM torneos_sistemas WHERE id = ?',
      [torneoId]
    );

    if (torneo.length === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const creadorId = torneo[0].created_by;

    // Obtener TODOS los organizadores
    const [organizadores] = await pool.execute(
      `SELECT 
        torg.id as organizador_id,
        torg.torneo_id,
        torg.usuario_id,
        torg.fecha_asignacion,
        u.nombre,
        u.apellidos,
        u.nombre_alias,
        u.email,
        u.estado_cuenta
      FROM organizadores_torneos torg
      INNER JOIN usuarios u ON torg.usuario_id = u.id
      WHERE torg.torneo_id = ?
      ORDER BY torg.fecha_asignacion ASC`,
      [torneoId]
    );

    // Procesar organizadores
    const organizadoresConInfo = organizadores.map(org => {
      const esCreador = org.usuario_id === creadorId;
      const esPendienteInvitacion = org.password && org.password.startsWith('TEMP_');
      
      let nombreCompleto;
      if (esPendienteInvitacion) {
        nombreCompleto = org.email; // Si es invitación, solo mostrar email
      } else {
        nombreCompleto = org.nombre_alias || 
                        `${org.nombre || ''} ${org.apellidos || ''}`.trim() || 
                        org.email;
      }

      return {
        organizador_id: org.organizador_id,
        usuario_id: org.usuario_id,
        nombre_usuario: nombreCompleto,
        email: org.email,
        estado_cuenta: org.estado_cuenta,
        fecha_asignacion: org.fecha_asignacion,
        es_creador: esCreador,
        es_invitacion_pendiente: esPendienteInvitacion,
        rol: esCreador ? 'creador' : 'organizador'
      };
    });

    // Separar por estado
    const activos = organizadoresConInfo.filter(org => 
      org.estado_cuenta === 'activo' && !org.es_invitacion_pendiente
    );
    
    const pendientes = organizadoresConInfo.filter(org => 
      org.estado_cuenta === 'pendiente_registro' || org.es_invitacion_pendiente
    );

    res.json(successResponse('Organizadores obtenidos', {
      activos,
      pendientes
    }));

  } catch (error) {
    console.error('❌ Error al obtener organizadores:', error);
    res.status(500).json(errorResponse('Error al obtener organizadores'));
  }
});

// ===== AGREGAR ORGANIZADOR AL TORNEO =====

router.post('/:torneoId/organizadores', verificarToken, verificarOrganizadorTorneo,async (req, res) => {
  try {
    const { torneoId } = req.params;
    const { email } = req.body;

    if (!email || !email.trim()) {
      return res.status(400).json(errorResponse('El email es obligatorio'));
    }

    const emailLimpio = email.toLowerCase().trim();

    // Validar formato de email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailLimpio)) {
      return res.status(400).json(errorResponse('Email inválido'));
    }

    // Verificar que el torneo existe
    const [torneo] = await pool.execute(
      `SELECT 
        id, 
        created_by, 
        nombre_torneo,
        fecha_inicio,
        fecha_fin,
        ubicacion,
        tipo_torneo,
        rondas_max
      FROM torneos_sistemas 
      WHERE id = ?`,
      [torneoId]
    );

    if (torneo.length === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const nombreTorneo = torneo[0].nombre_torneo;
    const creadorOriginal = torneo[0].created_by;

    // VERIFICAR QUE EL USUARIO SEA ORGANIZADOR DEL TORNEO
    const [esOrganizador] = await pool.execute(
      'SELECT id FROM organizadores_torneos WHERE torneo_id = ? AND usuario_id = ?',
      [torneoId, req.usuario.userId]
    );


    // Obtener datos del usuario que está invitando (para el email)
    const [usuarioInvitador] = await pool.execute(
      'SELECT nombre, apellidos, nombre_alias, email FROM usuarios WHERE id = ?',
      [req.usuario.userId]
    );

    const nombreInvitador = usuarioInvitador[0].nombre_alias || 
                           `${usuarioInvitador[0].nombre || ''} ${usuarioInvitador[0].apellidos || ''}`.trim() || 
                           usuarioInvitador[0].email;

    // Verificar si el usuario existe
    const [usuarioExistente] = await pool.execute(
      'SELECT id, email, estado_cuenta, password, nombre, apellidos, nombre_alias FROM usuarios WHERE email = ?',
      [emailLimpio]
    );

    let usuarioId;
    let tipoRespuesta;

    if (usuarioExistente.length > 0) {
      // Usuario existe
      usuarioId = usuarioExistente[0].id;
      const estadoCuenta = usuarioExistente[0].estado_cuenta;
      const esInvitacionTemporal = usuarioExistente[0].password && 
                                                        usuarioExistente[0].password.startsWith('TEMP_');

      // Verificar estado de la cuenta
      if (estadoCuenta === 'suspendido') {
        return res.status(400).json(
          errorResponse('Este usuario está suspendido y no puede ser organizador')
        );
      }

      // Verificar si ya es organizador
      const [yaEsOrganizador] = await pool.execute(
        'SELECT id FROM organizadores_torneos WHERE torneo_id = ? AND usuario_id = ?',
        [torneoId, usuarioId]
      );

      if (yaEsOrganizador.length > 0) {
        return res.status(400).json(
          errorResponse('Este usuario ya es organizador del torneo')
        );
      }

      if (estadoCuenta === 'activo' && !esInvitacionTemporal) {
        tipoRespuesta = 'activo';
        
        // Agregar a torneo_organizadores
        await pool.execute(
          `INSERT INTO organizadores_torneos (torneo_id, usuario_id)
           VALUES (?, ?)`,
          [torneoId, usuarioId]
        );

        //actualizar rol a organizador si no lo es ya.
        await pool.execute(
          `UPDATE usuarios SET rol = 'organizador' WHERE id = ? AND rol != 'organizador'`,
          [usuarioId]
        );

        const nombreCompleto = usuarioExistente[0].nombre_alias || 
                              `${usuarioExistente[0].nombre || ''} ${usuarioExistente[0].apellidos || ''}`.trim() || emailLimpio;

        // Enviar email a usuario YA registrado
        try {
          await enviarInvitacionOrganizadorRegistrado({
              destinatario: emailLimpio,
              nombreDestinatario: nombreCompleto, 
              creadorNombre: nombreInvitador,
              nombreTorneo: nombreTorneo,
              fechaInicio: new Date(torneo[0].fecha_inicio).toLocaleDateString('es-ES'),
              fechaFin: torneo[0].fecha_fin ? new Date(torneo[0].fecha_fin).toLocaleDateString('es-ES') : null,
              ubicacion: torneo[0].ubicacion,
              tipoTorneo: torneo[0].tipo_torneo,
              rondasMax: torneo[0].rondas_max,
            sistema: 'DRACULA'
          });
        } catch (emailError) {
          console.error('⚠️ Error al enviar email:', emailError);
          // No bloquear el proceso si falla el email
        }
      } else {
        tipoRespuesta = 'pendiente_registro';
        
        // Agregar a torneo_organizadores
        await pool.execute(
          `INSERT INTO organizadores_torneos (torneo_id, usuario_id)
           VALUES (?, ?)`,
          [torneoId, usuarioId]
        );
      }

    } else {
      // Usuario NO existe - crear usuario temporal con invitación
      const passwordTemporal = `TEMP_${crypto.randomBytes(16).toString('hex')}`;
      
      try {
        const [resultado] = await pool.execute(
          `INSERT INTO usuarios (
              nombre, 
              apellidos,
              email, 
              password,
              estado_cuenta,
              rol
          ) VALUES ('pendiente', 'registro', ?, ?, 'pendiente_registro', 'organizador')`,
          [
            emailLimpio,
            passwordTemporal
          ]
        );

        usuarioId = resultado.insertId;
        tipoRespuesta = 'invitacion_nueva';

        // Agregar a torneo_organizadores
        await pool.execute(
          `INSERT INTO organizadores_torneos (torneo_id, usuario_id)
           VALUES (?, ?)`,
          [torneoId, usuarioId]
        )

        // Enviar email a usuario NO registrado
        try {
          await enviarInvitacionOrganizadorNoRegistrado({
            destinatario: emailLimpio,
            nombreTorneo: nombreTorneo,
            creadorNombre: nombreInvitador,
            fechaInicio: new Date(torneo[0].fecha_inicio).toLocaleDateString('es-ES'),
            fechaFin: torneo[0].fecha_fin ? new Date(torneo[0].fecha_fin).toLocaleDateString('es-ES') : null,
            ubicacion: torneo[0].ubicacion || 'Por confirmar',
            tipoTorneo: torneo[0].tipo_torneo,
            rondasMax: torneo[0].rondas_max,
            sistema: 'DRACULA'
          });
          console.log(`📧 Email de invitación enviado a: ${emailLimpio}`);
        } catch (emailError) {
          console.error('⚠️ Error al enviar email:', emailError);
          // No bloquear el proceso si falla el email
        }

      } catch (insertError) {
        console.error('Error al crear usuario temporal:', insertError);
        if (insertError.code === 'ER_DUP_ENTRY') {
          return res.status(400).json(
            errorResponse('Este email ya está en uso')
          );
        }
        throw insertError;
      }
    }

    const mensajes = {
      'activo': `✅ ${emailLimpio} agregado como organizador. Se le ha enviado una notificación.`,
      'pendiente_registro': `⏳ ${emailLimpio} agregado como organizador (cuenta pendiente de activación)`,
      'invitacion_nueva': `📧 Invitación enviada a ${emailLimpio}. Debe registrarse para acceder`
    };

    return res.json(successResponse(mensajes[tipoRespuesta], {
      tipo: tipoRespuesta,
      email: emailLimpio,
      usuarioId
    }));

  } catch (error) {
    console.error('❌ Error al agregar organizador:', error);
    
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json(
        errorResponse('Error: duplicado detectado')
      );
    }
    
    res.status(500).json(errorResponse('Error al agregar organizador'));
  }
});

//=====ELIMINAR ORGANIZADOR DE TORNEO=====

router.delete('/:torneoId/organizadores/:organizadorId', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId, organizadorId } = req.params;

    // Verificar que el usuario actual es el creador del torneo
    const [torneo] = await pool.execute(
      'SELECT created_by FROM torneos_sistemas WHERE id = ?',
      [torneoId]
    );

    if (torneo.length === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }
    
    const creadorOriginal = torneo[0].created_by;

    // ✅ VERIFICAR QUE EL USUARIO ACTUAL SEA ORGANIZADOR DEL TORNEO
    const [usuarioEsOrganizador] = await pool.execute(
      'SELECT id FROM organizadores_torneos WHERE torneo_id = ? AND usuario_id = ?',
      [torneoId, req.usuario.userId]
    );


    // Obtener información del organizador a eliminar
    const [organizador] = await pool.execute(
      `SELECT 
        torg.id,
        torg.usuario_id,
        u.email,
        u.password,
        u.estado_cuenta
      FROM organizadores_torneos torg
      INNER JOIN usuarios u ON torg.usuario_id = u.id
      WHERE torg.id = ? AND torg.torneo_id = ?`,
      [organizadorId, torneoId]
    );

    if (organizador.length === 0) {
      return res.status(404).json(errorResponse('Organizador no encontrado'));
    }

    const usuarioIdAEliminar = organizador[0].usuario_id;
    const emailUsuario = organizador[0].email;
    const passwordUsuario = organizador[0].password;
    const esInvitacionTemporal = passwordUsuario && passwordUsuario.startsWith('TEMP_');

    //VERIFICAMOS QUE QUEDE AL MENOS UN ORGANIZADOR
    const [totalOrganizadores] = await pool.execute(
      'SELECT COUNT(*) as total FROM organizadores_torneos WHERE torneo_id = ?',
      [torneoId]
    );

    if (totalOrganizadores[0].total <= 1) {
      return res.status(400).json(
        errorResponse('No se puede eliminar. Debe quedar al menos un organizador en el torneo')
      );
    }

    // ⚠️ OPCIONAL: No permitir que un organizador se elimine a sí mismo
    // (puedes comentar esto si quieres permitirlo)
    if (Number(usuarioIdAEliminar) === Number(req.usuario.userId)) {
      return res.status(400).json(
        errorResponse('No puedes eliminarte a ti mismo como organizador. Pídele a otro organizador que lo haga.')
      );
    }

//SI SE ELIMINA AL CREADOR ORIGINAL, ASIGNAR NUEVO CREADOR
    if (Number(usuarioIdAEliminar) === Number(creadorOriginal)) {
      // Obtener el siguiente organizador más antiguo
      const [nuevoCreador] = await pool.execute(
        `SELECT usuario_id 
         FROM organizadores_torneos 
         WHERE torneo_id = ? AND usuario_id != ?
         ORDER BY fecha_asignacion ASC
         LIMIT 1`,
        [torneoId, usuarioIdAEliminar]
      );

      if (nuevoCreador.length > 0) {
        // Actualizar el creador del torneo
        await pool.execute(
          'UPDATE torneos_sistemas SET created_by = ? WHERE id = ?',
          [nuevoCreador[0].usuario_id, torneoId]
        );
      }
    }

    // Eliminar de torneo_organizadores
    const [result] = await pool.execute(
      'DELETE FROM organizadores_torneos WHERE id = ? AND torneo_id = ?',
      [organizadorId, torneoId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json(errorResponse('No se pudo eliminar el organizador'));
    }

    // Si era una invitación temporal, verificar si tiene otros torneos
    if (esInvitacionTemporal) {
      // Verificar si tiene otros torneos asignados
      const [otrosTorneos] = await pool.execute(
        'SELECT COUNT(*) as total FROM organizadores_torneos WHERE usuario_id = ?',
        [usuarioIdAEliminar]
      );

      if (otrosTorneos[0].total === 0) {
        // No tiene más torneos, eliminar usuario temporal
        await pool.execute(
          'DELETE FROM usuarios WHERE id = ? AND password LIKE "TEMP_%"',
          [usuarioIdAEliminar]
        );
      }
    }

    res.json(successResponse('Organizador eliminado exitosamente', {
      email: emailUsuario,
      nuevo_creador_asignado: Number(usuarioIdAEliminar) === Number(creadorOriginal)
    }));

  } catch (error) {
    console.error('❌ Error al eliminar organizador:', error);
    res.status(500).json(errorResponse('Error al eliminar organizador'));
  }
});

// ===== REENVIAR EMAIL PARA AGREGAR  ORGANIZADOR (SUPERADMIN) =====

router.post('/:torneoId/organizadores/:organizadorId/reenviar', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId, organizadorId } = req.params;

    // Obtener información del torneo y organizador
    const [data] = await pool.execute(
      `SELECT 
        ts.nombre_torneo,
        ts.fecha_inicio,
        ts.fecha_fin,
        ts.ubicacion,
        ts.tipo_torneo,
        ts.rondas_max,
        u.email,
        u.nombre,
        u.apellidos,
        u.nombre_alias,
        u.estado_cuenta,
        u.password
      FROM organizadores_torneos ot
      INNER JOIN torneos_sistemas ts ON ot.torneo_id = ts.id
      INNER JOIN usuarios u ON ot.usuario_id = u.id
      WHERE ot.id = ? AND ot.torneo_id = ?`,
      [organizadorId, torneoId]
    );

    if (data.length === 0) {
      return res.status(404).json(errorResponse('Organizador o torneo no encontrado'));
    }

    const info = data[0];
    const esPendiente = info.estado_cuenta === 'pendiente_registro' || 
                       (info.password && info.password.startsWith('TEMP_'));

    if (!esPendiente) {
      return res.status(400).json(
        errorResponse('Solo se pueden reenviar invitaciones a usuarios pendientes')
      );
    }

    // Obtener datos del usuario que está invitando (para el email)
    const [usuarioInvitador] = await pool.execute(
      'SELECT nombre, apellidos, nombre_alias, email FROM usuarios WHERE id = ?',
      [req.usuario.userId]
    );

    const nombreInvitador = usuarioInvitador[0].nombre_alias || 
                           `${usuarioInvitador[0].nombre || ''} ${usuarioInvitador[0].apellidos || ''}`.trim() || 
                           usuarioInvitador[0].email;

    const nombreCompleto = info.nombre_alias || 
                          `${info.nombre || ''} ${info.apellidos || ''}`.trim() || 
                          info.email;

    // Reenviar email
    try {
      if (info.password && info.password.startsWith('TEMP_')) {
        // Usuario no registrado
        await enviarInvitacionOrganizadorNoRegistrado({
          destinatario: info.email,
          nombreTorneo: info.nombre_torneo,
          creadorNombre: nombreInvitador,
          fechaInicio: info.fecha_inicio ? new Date(info.fecha_inicio).toLocaleDateString('es-ES') : null,
          fechaFin: info.fecha_fin ? new Date(info.fecha_fin).toLocaleDateString('es-ES') : null,
          ubicacion: info.ubicacion || 'Por confirmar',
          tipoTorneo: info.tipo_torneo,
          rondasMax: info.rondas_max,
          sistema: 'DRACULA'
        });
      } else {
        // Usuario registrado pero pendiente
        await enviarInvitacionOrganizadorRegistrado({
          destinatario: info.email,
          nombreDestinatario: nombreCompleto,
          creadorNombre: nombreInvitador,
          nombreTorneo: info.nombre_torneo,
          fechaInicio: info.fecha_inicio ? new Date(info.fecha_inicio).toLocaleDateString('es-ES') : null,
          fechaFin: info.fecha_fin ? new Date(info.fecha_fin).toLocaleDateString('es-ES') : null,
          ubicacion: info.ubicacion,
          tipoTorneo: info.tipo_torneo,
          rondasMax: info.rondas_max,
          sistema: 'DRACULA'
        });
      }

      res.json(successResponse('Invitación reenviada exitosamente', {
        email: info.email,
        nombreTorneo: info.nombre_torneo
      }));

    } catch (emailError) {
      console.error('❌ Error al reenviar email:', emailError);
      return res.status(500).json(
        errorResponse('Error al enviar el email de invitación')
      );
    }

  } catch (error) {
    console.error('❌ Error al reenviar invitación:', error);
    res.status(500).json(errorResponse('Error al reenviar invitación'));
  }
});

// ======INSCRIBIRSE EN TORNEO=====

router.post('/:torneoId/inscripcion', verificarToken, upload.single('lista_ejercito'), async (req, res) => {
  try {
    const { torneoId } = req.params;
    const usuarioId = req.usuario.userId;
    const { nombre_banda, banda } = req.body;

    if(!nombre_banda || !nombre_banda.trim()) {
      return  res.status(400).json(
        errorResponse('El nombre de la banda es obligatorio')
      );
    } 

     if (!banda || !banda.trim()) {
      return res.status(400).json(
        errorResponse('La banda es obligatoria')
      );
    }

    // Validar que el torneo existe 
    const [torneos] = await pool.execute(
      'SELECT nombre_torneo, puntos_ejercito FROM torneos_sistemas WHERE id = ?',
      [torneoId]
    );

    if (torneos.length === 0) {
      return res.status(404).json(
        errorResponse('Torneo no encontrado')
      );
    }

    const torneo = torneos[0];

    // Verificar si ya está inscrito
    const [inscripcionExistente] = await pool.execute(
      'SELECT id FROM jugador_torneo_dracula WHERE torneo_id = ? AND jugador_id = ?',
      [torneoId, usuarioId]
    );

    if (inscripcionExistente.length > 0) {
      return res.status(400).json(
        errorResponse('Ya estás inscrito en este torneo')
      );
    }

    let listaEjercito = null;
    let listaNombre = null;
    let listaTamaño = null;

    if (req.file) {
      listaEjercito = req.file.buffer;
      listaNombre = req.file.originalname;
      listaTamaño = req.file.size;
      console.log(`📄 Lista recibida: ${listaNombre} (${listaTamaño} bytes)`);
    }
    
    // Insertar inscripción
    const [resultado] = await pool.execute(
      `INSERT INTO jugador_torneo_dracula (
          torneo_id, 
          jugador_id, 
          nombre_banda,
          banda,
          lista_ejercito,
          lista_nombre,
          lista_tamaño,
          pagado,
          puntos_victoria,
          puntos_ronda
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0)`,
        [
          torneoId,
          usuarioId,
          nombre_banda,
          banda,
          listaEjercito,
          listaNombre,
          listaTamaño 
        ]
      );

    console.log(`✅ Usuario ${usuarioId} inscrito en torneo ${torneoId}`);

    res.json(
      successResponse('Inscripción realizada exitosamente', {
        inscripcionId: resultado.insertId,
        torneoId,
        torneoNombre: torneo.nombre_torneo,
        usuarioId,
        nombre_banda,
        banda,
        tiene_lista_pdf: !!req.file
      })
    );

  } catch (error) {
    console.error('❌ Error al inscribirse:', error);
     if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json(
          errorResponse('El archivo PDF excede el tamaño máximo de 16MB')
        );
      }
      return res.status(400).json(errorResponse(error.message));
    }

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json(
        errorResponse('Ya estás inscrito en este torneo')
      );
    }

    res.status(500).json(errorResponse('Error interno del servidor'));
  }
});

// =====OBTENER MI INSCRIPCIÓN=====

router.get('/:torneoId/obtenerInscripcion', verificarToken, async (req, res) => {
    try {
        const { torneoId } = req.params;
        const jugadorId = req.usuario.userId;
        
        const [inscripcion] = await pool.execute(`
          SELECT 
            jtd.id,
            jtd.torneo_id,
            jtd.jugador_id,
            jtd.nombre_banda,
            jtd.banda,
            jtd.lista_nombre,
            jtd.lista_tamaño,
            jtd.pagado,
            jtd.puntos_victoria,
            jtd.puntos_ronda,
            jtd.created_at
          FROM jugador_torneo_dracula jtd
          WHERE jtd.torneo_id = ? AND jtd.jugador_id = ?
        `, [torneoId, jugadorId]);

        if (inscripcion.length === 0) {
          return res.status(404).json(
            errorResponse('No estás inscrito en este torneo')
          );
        }

        res.json(
          successResponse('Inscripción obtenida exitosamente', inscripcion[0])
        );

      } catch (error) {
        console.error('❌ Error al obtener inscripción:', error);
        res.status(500).json(errorResponse('Error interno del servidor'));
      }
});

// =====ACTUALIZAR INSCRIPCIÓN=====

router.put('/:torneoId/actualizarInscripcion', verificarToken, upload.single('lista_ejercito'), async (req, res) => {
    const connection = await pool.getConnection();
    
    try {
        const { torneoId } = req.params;
        const jugadorId = req.usuario.userId

        const {nombre_banda, banda } = req.body;

        if(!nombre_banda || !nombre_banda.trim()) {
            await connection.rollback();
            return  res.status(400).json(
                errorResponse('El nombre de la banda es obligatorio')
            );
        } 

         if (!banda || !banda.trim()) {
            await connection.rollback();
            return res.status(400).json(
                errorResponse('La banda es obligatoria')
            );
        }

        await connection.beginTransaction();

        // Verificar que está inscrito
        const [inscripcion] = await connection.execute(
            'SELECT id FROM jugador_torneo_dracula WHERE torneo_id = ? AND jugador_id = ?',
            [torneoId, jugadorId]
        );

        if (inscripcion.length === 0) {
            await connection.rollback();
            return res.status(404).json(errorResponse('No estás inscrito en este torneo'));
        }

        const [torneos] = await connection.execute(`
            SELECT 
                ts.id,
                ts.nombre_torneo,
                ts.estado,
                ts.puntos_ejercito
            FROM torneos_sistemas ts
            WHERE ts.id = ? AND ts.sistema = "DRACULA"
        `, [torneoId]);

          if (torneos.length === 0) {
            await connection.rollback();
            return res.status(404).json(errorResponse('Torneo no encontrado'));
          }
        
         if (torneos[0].estado !== 'pendiente') {
            await connection.rollback();
            return res.status(400).json(
                errorResponse('No se pueden modificar inscripciones. El torneo ya no está en estado pendiente')
            );
        }

       let updateFields = ['nombre_banda = ?', 'banda = ?'];
        let updateValues = [nombre_banda, banda];

        if (req.file) {
            updateFields.push('lista_ejercito = ?');
            updateFields.push('lista_nombre = ?');
            updateFields.push('lista_tamaño = ?');
            updateValues.push(req.file.buffer, req.file.originalname, req.file.size);
            console.log(`📄 Nueva lista recibida: ${req.file.originalname} (${req.file.size} bytes)`);
        }

        updateValues.push(torneoId, jugadorId);

        // Actualizar inscripción
         const [resultado] = await connection.execute(`
            UPDATE jugador_torneo_dracula 
            SET ${updateFields.join(', ')}
            WHERE torneo_id = ? AND jugador_id = ?
        `, updateValues);

        if (resultado.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json(errorResponse('Error al actualizar inscripción'));
        }

        await connection.commit();

        const [inscripcionActualizada] = await connection.execute(`
            SELECT 
                id,
                torneo_id,
                jugador_id,
                nombre_banda,
                banda,
                lista_nombre,
                lista_tamaño,
                pagado,
                puntos_victoria,
                puntos_ronda,
                created_at
            FROM jugador_torneo_dracula 
            WHERE torneo_id = ? AND jugador_id = ?
        `, [torneoId, jugadorId]);

        res.json(
            successResponse('Inscripción actualizada correctamente', {
                inscripcion: inscripcionActualizada[0],
                lista_actualizada: !!req.file
            })
        );

    } catch (error) {
        await connection.rollback();
        console.error('❌ Error al actualizar inscripción:', error);
        
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).json(
                    errorResponse('El archivo PDF excede el tamaño máximo de 5MB')
                );
            }
            return res.status(400).json(errorResponse(error.message));
        }
        
        res.status(500).json(errorResponse('Error al actualizar inscripción'));
    } finally {
        connection.release();
    }
});

// ==========================================
// GESTIÓN DE JUGADORES - DRACULA'S AMERICA (organizadores y coorganizadores)
// Permisos: verificarOrganizadorTorneo (creador, coorganizadores y superadmin)
// ==========================================

// ¿Es organizador del torneo? (creador o coorganizador)
const esOrganizadorDelTorneo = async (conn, torneoId, userId) => {
  const [rows] = await conn.execute(
    `SELECT 1 FROM torneos_sistemas WHERE id = ? AND created_by = ?
     UNION
     SELECT 1 FROM organizadores_torneos WHERE torneo_id = ? AND usuario_id = ?
     LIMIT 1`,
    [torneoId, userId, torneoId, userId]
  );
  return rows.length > 0;
};

// Datos del torneo para los emails de invitación
const obtenerInfoTorneoParaEmail = async (torneoId) => {
  const [rows] = await pool.execute(
    `SELECT t.*, u.nombre AS organizador_nombre, u.apellidos AS organizador_apellidos, u.email AS organizador_email
     FROM torneos_sistemas t
     LEFT JOIN usuarios u ON t.created_by = u.id
     WHERE t.id = ?`,
    [torneoId]
  );
  if (rows.length === 0) return null;

  const t = rows[0];
  return {
    nombre_torneo: t.nombre_torneo,
    sistema: t.sistema,
    tipo_torneo: t.tipo_torneo,
    ubicacion: t.ubicacion,
    fecha_inicio: t.fecha_inicio,
    fecha_fin: t.fecha_fin,
    puntos_ejercito: t.puntos_ejercito,
    puntos_banda: t.puntos_banda,
    organizador: {
      nombre: `${t.organizador_nombre || ''} ${t.organizador_apellidos || ''}`.trim(),
      email: t.organizador_email
    }
  };
};

// =====AÑADIR JUGADOR INDIVIDUAL MANUALMENTE (ORGANIZADORES)=====

router.post('/:torneoId/add-individual-participant', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  const { torneoId } = req.params;
  const participante = req.body?.participante || {};

  const nombre = (participante.nombre || '').trim();
  const email = (participante.email || '').trim().toLowerCase() || null;

  if (!nombre) {
    return res.status(400).json(errorResponse('El nombre es obligatorio'));
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json(errorResponse('Email inválido'));
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [torneos] = await connection.execute(
      `SELECT id, estado, participantes_max
       FROM torneos_sistemas
       WHERE id = ? AND sistema = 'DRACULA'`,
      [torneoId]
    );

    if (torneos.length === 0) {
      await connection.rollback();
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const torneo = torneos[0];

    if (torneo.estado !== 'pendiente') {
      await connection.rollback();
      return res.status(400).json(errorResponse('Solo se pueden añadir participantes a torneos en estado PENDIENTE'));
    }

    // Plazas
    if (torneo.participantes_max) {
      const [[{ total }]] = await connection.execute(
        'SELECT COUNT(*) AS total FROM jugador_torneo_dracula WHERE torneo_id = ?',
        [torneoId]
      );
      if (total >= torneo.participantes_max) {
        await connection.rollback();
        return res.status(400).json(errorResponse('El torneo está completo'));
      }
    }

    // ¿Usuario existente?
    let usuarioId = null;
    let esNuevoUsuario = false;

    if (email) {
      const [existente] = await connection.execute(
        'SELECT id, estado_cuenta FROM usuarios WHERE LOWER(email) = ?',
        [email]
      );

      if (existente.length > 0) {
        if (existente[0].estado_cuenta === 'suspendido') {
          await connection.rollback();
          return res.status(400).json(errorResponse('Este usuario está suspendido'));
        }

        usuarioId = existente[0].id;

        const [yaInscrito] = await connection.execute(
          'SELECT id FROM jugador_torneo_dracula WHERE torneo_id = ? AND jugador_id = ?',
          [torneoId, usuarioId]
        );

        if (yaInscrito.length > 0) {
          await connection.rollback();
          return res.status(400).json(errorResponse('Este usuario ya está inscrito en el torneo'));
        }
      }
    }

    // Si no existe, se crea pendiente de registro
    if (!usuarioId) {
      const passwordHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);

      const [nuevoUsuario] = await connection.execute(
        `INSERT INTO usuarios (nombre, apellidos, email, password, estado_cuenta, created_at)
         VALUES (?, 'Pendiente', ?, ?, 'pendiente_registro', NOW())`,
        [nombre, email, passwordHash]
      );

      usuarioId = nuevoUsuario.insertId;
      esNuevoUsuario = true;
    }

    // Inscripción
    const [jugadorInsertado] = await connection.execute(
      `INSERT INTO jugador_torneo_dracula (
         torneo_id, jugador_id, nombre_banda, banda, puntos_victoria, puntos_ronda,
         lista_ejercito, lista_nombre, lista_tamaño,
         pagado, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0, NOW())`,
      [torneoId, usuarioId, (participante.nombre_banda || 'Por definir').trim(), (participante.banda || participante.ejercito || 'Por definir').trim(), 0, 0]
    );

    // Fila inicial en la clasificación del sistema
    await connection.execute(
      `INSERT INTO clasificacion_jugadores_dracula (torneo_id, jugador_id, partidas_jugadas, partidas_ganadas, partidas_empatadas, partidas_perdidas, puntos_victoria_totales, puntos_ronda_totales)
       VALUES (?, ?, 0, 0, 0, 0, 0, 0)`,
      [torneoId, usuarioId]
    );

    await connection.commit();

    // Email de invitación (si falla, el jugador queda añadido igual)
    let emailEnviado = false;
    if (email) {
      try {
        const torneoInfo = await obtenerInfoTorneoParaEmail(torneoId);
        const resultado = await enviarInvitarJugador(
          { nombre, email, esNuevo: esNuevoUsuario, banda: participante.banda || participante.ejercito || null, nombre_banda: participante.nombre_banda || null },
          torneoInfo
        );
        emailEnviado = !!resultado?.success;
      } catch (emailError) {
        console.error('❌ Error al enviar email de invitación:', emailError);
      }
    }

    res.json(successResponse(
      emailEnviado
        ? 'Jugador añadido correctamente. Se ha enviado un email de invitación.'
        : 'Jugador añadido correctamente.',
      { jugadorTorneoId: jugadorInsertado.insertId, usuarioId, esNuevoUsuario, emailEnviado }
    ));

  } catch (error) {
    await connection.rollback();
    console.error('❌ Error al añadir jugador individual:', error);
    res.status(500).json(errorResponse('Error al añadir jugador'));
  } finally {
    connection.release();
  }
});

// ===== REENVIAR INVITACIÓN A TODOS LOS JUGADORES (ORGANIZADORES) =====
// ⚠️ Debe ir ANTES que la ruta individual (/jugadores/:jugadorId/...)

const reenviarInvitacionTodos = async (req, res) => {
  try {
    const { torneoId } = req.params;

    const torneoInfo = await obtenerInfoTorneoParaEmail(torneoId);
    if (!torneoInfo) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const [jugadores] = await pool.execute(
      `SELECT jtd.id, jtd.banda, jtd.nombre_banda, u.nombre, u.apellidos, u.email, u.estado_cuenta
       FROM jugador_torneo_dracula jtd
       INNER JOIN usuarios u ON jtd.jugador_id = u.id
       WHERE jtd.torneo_id = ?
       ORDER BY u.nombre ASC`,
      [torneoId]
    );

    if (jugadores.length === 0) {
      return res.status(404).json(errorResponse('No hay jugadores en este torneo'));
    }

    const totales = { enviados: 0, fallidos: 0, pendientesRegistro: 0, registrados: 0 };
    const resultadosPorJugador = [];

    // Uno a uno para no saturar el servidor de correo
    for (const j of jugadores) {
      const nombre = `${j.nombre || ''} ${j.apellidos || ''}`.trim();
      const esNuevo = j.estado_cuenta === 'pendiente_registro';
      if (esNuevo) totales.pendientesRegistro++; else totales.registrados++;

      if (!j.email) {
        totales.fallidos++;
        resultadosPorJugador.push({ nombre, email: null, enviado: false, error: 'Sin email' });
        continue;
      }

      try {
        const r = await enviarInvitarJugador(
          { nombre, email: j.email, esNuevo, banda: j.banda, nombre_banda: j.nombre_banda },
          torneoInfo
        );
        if (r?.success) {
          totales.enviados++;
          resultadosPorJugador.push({ nombre, email: j.email, enviado: true, error: null });
        } else {
          totales.fallidos++;
          resultadosPorJugador.push({ nombre, email: j.email, enviado: false, error: r?.error || 'Error al enviar' });
        }
      } catch (err) {
        totales.fallidos++;
        resultadosPorJugador.push({ nombre, email: j.email, enviado: false, error: err.message });
        console.error(`❌ Error al enviar invitación a ${j.email}:`, err.message);
      }
    }

    res.json(successResponse(
      `Invitaciones procesadas: ${totales.enviados} enviadas, ${totales.fallidos} fallidas`,
      { totales, resultadosPorJugador }
    ));

  } catch (error) {
    console.error('❌ Error al reenviar invitaciones:', error);
    res.status(500).json(errorResponse('Error al reenviar las invitaciones'));
  }
};

// URL nueva y la antigua (por compatibilidad con el frontend actual)
router.post('/:torneoId/jugadores/reenviarInvitacionTodos', verificarToken, verificarOrganizadorTorneo, reenviarInvitacionTodos);
router.post('/:torneoId/reenviarTodosJugadores', verificarToken, verificarOrganizadorTorneo, reenviarInvitacionTodos);

// ===== REENVIAR INVITACIÓN A UN JUGADOR (ORGANIZADORES) =====

router.post('/:torneoId/jugadores/:jugadorId/reenviarInvitacionInd', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId, jugadorId } = req.params; // jugadorId = jugador_torneo_dracula.id

    const [jugadorData] = await pool.execute(
      `SELECT jtd.id, jtd.banda, jtd.nombre_banda, u.nombre, u.apellidos, u.email, u.estado_cuenta
       FROM jugador_torneo_dracula jtd
       INNER JOIN usuarios u ON jtd.jugador_id = u.id
       WHERE jtd.id = ? AND jtd.torneo_id = ?`,
      [jugadorId, torneoId]
    );

    if (jugadorData.length === 0) {
      return res.status(404).json(errorResponse('Jugador no encontrado en este torneo'));
    }

    const j = jugadorData[0];

    if (!j.email) {
      return res.status(400).json(errorResponse('Este jugador no tiene email, no se le puede enviar la invitación'));
    }

    const torneoInfo = await obtenerInfoTorneoParaEmail(torneoId);
    if (!torneoInfo) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const nombre = `${j.nombre || ''} ${j.apellidos || ''}`.trim();

    const resultado = await enviarInvitarJugador(
      { nombre, email: j.email, esNuevo: j.estado_cuenta === 'pendiente_registro', banda: j.banda, nombre_banda: j.nombre_banda },
      torneoInfo
    );

    if (!resultado?.success) {
      return res.status(500).json(errorResponse('No se pudo reenviar la invitación'));
    }

    res.json(successResponse(`Invitación reenviada correctamente a ${nombre}`, { jugador: nombre, email: j.email }));

  } catch (error) {
    console.error('❌ Error al reenviar invitación individual:', error);
    res.status(500).json(errorResponse('Error al reenviar la invitación'));
  }
});

//======ACTUALIZAR EL PAGO INSCRIPCION (organizadores y coorganizadores)=====

router.patch('/:torneoId/jugadores/:jugadorId/pago', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId, jugadorId } = req.params; // jugadorId = jugador_torneo_dracula.id
    const { pagado } = req.body;

    if (!['pendiente', 'pagado'].includes(pagado)) {
      return res.status(400).json(errorResponse('Valor de pago inválido'));
    }

    const [result] = await pool.execute(
      `UPDATE jugador_torneo_dracula SET pagado = ? WHERE torneo_id = ? AND id = ?`,
      [pagado === 'pagado' ? 1 : 0, torneoId, jugadorId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json(errorResponse('Inscripción no encontrada'));
    }

    res.json(successResponse(`Estado de pago actualizado a: ${pagado}`, {
      inscripcionId: Number(jugadorId),
      pagado
    }));

  } catch (error) {
    console.error('❌ Error al actualizar pago:', error);
    res.status(500).json(errorResponse('Error al actualizar estado de pago'));
  }
});

// ====== VERIFICAR SI TODOS LOS PARTICIPANTES HAN PAGADO (organizadores y coorganizadores) ======

router.get('/:torneoId/verificarPagos', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId } = req.params;

    const [torneo] = await pool.execute(
      `SELECT id FROM torneos_sistemas WHERE id = ? AND sistema = 'DRACULA'`,
      [torneoId]
    );

    if (!torneo.length) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const [jugadores] = await pool.execute(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN pagado = 1 THEN 1 ELSE 0 END) AS pagados
       FROM jugador_torneo_dracula WHERE torneo_id = ?`,
      [torneoId]
    );

    const total = Number(jugadores[0].total) || 0;
    const pagados = Number(jugadores[0].pagados) || 0;

    res.json(successResponse('Estadísticas de pago obtenidas', {
      todosPagados: total > 0 && total === pagados,
      total,
      pagados,
      pendientes: total - pagados
    }));

  } catch (error) {
    console.error('❌ Error al verificar pagos:', error);
    res.status(500).json(errorResponse('Error al verificar pagos'));
  }
});

// =====ELIMINAR TORNEO (organizadores y coorganizadores)======

router.delete('/:torneoId/eliminarTorneo', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  const { torneoId } = req.params;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [torneoExistente] = await connection.execute(
      `SELECT nombre_torneo FROM torneos_sistemas WHERE id = ? AND sistema = 'DRACULA'`,
      [torneoId]
    );

    if (torneoExistente.length === 0) {
      await connection.rollback();
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const [[{ total }]] = await connection.execute(
      'SELECT COUNT(*) AS total FROM jugador_torneo_dracula WHERE torneo_id = ?',
      [torneoId]
    );

    if (total > 0) {
      await connection.rollback();
      return res.status(400).json(errorResponse('No se puede eliminar un torneo que ya tiene participantes inscritos'));
    }

    // Primero las filas que dependen del torneo
    await connection.execute('DELETE FROM organizadores_torneos WHERE torneo_id = ?', [torneoId]);
    await connection.execute('DELETE FROM torneos_sistemas WHERE id = ?', [torneoId]);

    await connection.commit();

    const nombre = torneoExistente[0].nombre_torneo;
    res.json(successResponse(`Torneo "${nombre}" eliminado exitosamente`));

  } catch (error) {
    await connection.rollback();
    console.error('❌ Error al eliminar torneo:', error);
    res.status(500).json(errorResponse(manejarErrorDB(error)));
  } finally {
    connection.release();
  }
});

// =====ELIMINAR JUGADOR DEL TORNEO=====
// Pueden hacerlo los organizadores del torneo o el propio jugador (darse de baja).
// :jugadorId = usuarios.id (es lo que envía el frontend)

router.delete('/:torneoId/jugadores/:jugadorId', verificarToken, async (req, res) => {
  try {
    const { torneoId, jugadorId } = req.params;
    const userId = req.usuario.userId;

    const [torneoExistente] = await pool.execute(
      `SELECT nombre_torneo, estado FROM torneos_sistemas WHERE id = ? AND sistema = 'DRACULA'`,
      [torneoId]
    );

    if (torneoExistente.length === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const [participante] = await pool.execute(
      `SELECT jtd.id, jtd.jugador_id, u.nombre, u.apellidos
       FROM jugador_torneo_dracula jtd
       INNER JOIN usuarios u ON jtd.jugador_id = u.id
       WHERE jtd.torneo_id = ? AND jtd.jugador_id = ?`,
      [torneoId, jugadorId]
    );

    if (participante.length === 0) {
      return res.status(404).json(errorResponse('El jugador no está inscrito en este torneo'));
    }

    // Permisos: organizador del torneo o el propio jugador
    const esPropioJugador = Number(participante[0].jugador_id) === Number(userId);
    if (!esPropioJugador && !(await esOrganizadorDelTorneo(pool, torneoId, userId))) {
      return res.status(403).json(errorResponse('No tienes permisos para eliminar esta inscripción'));
    }

    if (torneoExistente[0].estado !== 'pendiente') {
      return res.status(400).json(errorResponse('Solo se pueden eliminar jugadores con el torneo pendiente'));
    }

    const inscripcionId = participante[0].id; // las partidas guardan jugador_torneo_dracula.id
    const nombreJugador = `${participante[0].nombre} ${participante[0].apellidos || ''}`.trim();

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM partidas_dracula
       WHERE torneo_id = ? AND (jugador1_id = ? OR jugador2_id = ? OR jugador3_id = ? OR jugador4_id = ?)`,
      [torneoId, inscripcionId, inscripcionId, inscripcionId, inscripcionId]
    );

    if (total > 0) {
      return res.status(400).json(
        errorResponse(`No se puede eliminar a ${nombreJugador} porque ya tiene ${total} partida(s) registrada(s) en este torneo`)
      );
    }

    await pool.execute('DELETE FROM clasificacion_jugadores_dracula WHERE torneo_id = ? AND jugador_id = ?', [torneoId, participante[0].jugador_id]);

    await pool.execute('DELETE FROM jugador_torneo_dracula WHERE id = ?', [inscripcionId]);

    res.json(successResponse(`${nombreJugador} ha sido eliminado del torneo "${torneoExistente[0].nombre_torneo}"`, {
      torneoId: Number(torneoId),
      jugadorId: Number(jugadorId),
      nombreJugador
    }));

  } catch (error) {
    console.error('❌ Error al eliminar jugador del torneo:', error);
    res.status(500).json(errorResponse(manejarErrorDB(error)));
  }
});

 //====================================================
  //METODOS PARA ACCEDER A JUGADORES DE LOS TORNEOS DRACULAS
  //====================================================

// =======OBTENER JUGADORES DE UN TORNEO=======

router.get('/:torneoId/jugadores', async (req, res) => {
    try {
        const { torneoId } = req.params;
        
        const [jugadores] = await pool.execute(`
            SELECT 
                jtd.id,
                jtd.jugador_id,
                u.nombre as jugador_nombre,
                u.apellidos as jugador_apellidos,
                u.nombre_alias,
                u.club,
                u.localidad,
                u.pais,
                jtd.banda,
                jtd.nombre_banda,
                (jtd.lista_ejercito IS NOT NULL) AS tiene_lista,
                (jtd.lista_ejercito IS NOT NULL) AS lista_ejercito,
                jtd.lista_nombre,
                jtd.lista_tamaño,
                jtd.pagado,
                jtd.puntos_victoria,
                jtd.puntos_ronda,
                jtd.created_at as fecha_inscripcion
            FROM jugador_torneo_dracula jtd
            INNER JOIN usuarios u ON jtd.jugador_id = u.id
            WHERE jtd.torneo_id = ?
        `, [torneoId]);
        
        res.json(successResponse('Jugadores obtenidos', jugadores));
        
    } catch (error) {
        console.error('Error al obtener jugadores:', error);
        res.status(500).json(errorResponse('Error al obtener jugadores'));
    }
});

// =======VER LISTA PDF DE UN JUGADOR (ruta antigua)=======
// Se mantiene por compatibilidad: redirige a la ruta pública de listas

router.get('/:torneoId/jugadores/:jugadorId/lista-pdf', (req, res) => {
  const { torneoId, jugadorId } = req.params;
  res.redirect(307, `${req.baseUrl}/${torneoId}/listasEjercitos-pdf/${jugadorId}?ver=1`);
});

// =====CAMBIAR ESTADO DEL TORNEO DRACULA=====

router.put('/:torneoId/estado', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  const { torneoId } = req.params;
  const { estado } = req.body;

  if (!estado) {
    return res.status(400).json(errorResponse('El estado es requerido'));
  }

  const estadosPermitidos = ['pendiente', 'en_curso', 'finalizado'];
  if (!estadosPermitidos.includes(estado)) {
    return res.status(400).json(
      errorResponse(`Estado no válido. Debe ser: ${estadosPermitidos.join(', ')}`)
    );
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [torneo] = await connection.query(
      'SELECT id, estado, nombre_torneo FROM torneos_sistemas WHERE id = ? AND sistema = ?',
      [torneoId, 'DRACULA']
    );

    if (torneo.length === 0) {
      await connection.rollback();
      return res.status(404).json(errorResponse('Torneo DRACULA no encontrado'));
    }

    const estadoActual = torneo[0].estado;

    if (estadoActual === 'cancelado') {
      await connection.rollback();
      return res.status(400).json(
        errorResponse('No se puede cambiar el estado de un torneo cancelado')
      );
    }

    if (estadoActual === 'finalizado' && estado === 'finalizado') {
      await connection.rollback();
      return res.status(400).json(errorResponse('El torneo ya está finalizado'));
    }

    await connection.query(
      'UPDATE torneos_sistemas SET estado = ? WHERE id = ?',
      [estado, torneoId]
    );

    await connection.commit();

    return res.json(
      successResponse(`Estado del torneo actualizado a "${estado}"`, {
        id: parseInt(torneoId),
        nombre_torneo: torneo[0].nombre_torneo,
        estado_anterior: estadoActual,
        estado_nuevo: estado
      })
    );

  } catch (error) {
    await connection.rollback();
    console.error('Error al cambiar estado del torneo DRACULA:', error.message);
    return res.status(500).json(errorResponse('Error al cambiar el estado del torneo'));
  } finally {
    connection.release();
  }
});

  // ==========================================
  // MÉTODOS DE PARTIDAS
  // ==========================================

// ======= OBTENER PARTIDAS DE UN TORNEO =========

router.get('/:torneoId/partidasTorneoDracula', async (req, res) => {
  try {
    const { torneoId } = req.params;
    const { ronda } = req.query;
    
    let whereClause = 'WHERE pe.torneo_id = ?';
    let params = [torneoId];
    
    if (ronda) {
      whereClause += ' AND pe.ronda = ?';
      params.push(ronda);
    }
    
    // Mesas de 2 a 4 jugadores: pe.jugadorN_id = jugador_torneo_dracula.id
    const [partidas] = await pool.execute(`
      SELECT 
        pe.id,
        pe.torneo_id,
        pe.ronda,
        pe.mesa,
        pe.nombre_partida,
        pe.es_bye,
        pe.resultado_pd,
        pe.resultado_confirmado,
        pe.puntos_victoria_j1, pe.puntos_victoria_j2, pe.puntos_victoria_j3, pe.puntos_victoria_j4,
        pe.puntos_ronda_j1,    pe.puntos_ronda_j2,    pe.puntos_ronda_j3,    pe.puntos_ronda_j4,
        COALESCE(pe.objetivos_cumplidos_j1, 0) AS objetivos_cumplidos_j1,
        COALESCE(pe.objetivos_cumplidos_j2, 0) AS objetivos_cumplidos_j2,
        COALESCE(pe.objetivos_cumplidos_j3, 0) AS objetivos_cumplidos_j3,
        COALESCE(pe.objetivos_cumplidos_j4, 0) AS objetivos_cumplidos_j4,
        pe.created_at,
        pe.fecha_partida,
        pe.jugador1_id, pe.jugador2_id, pe.jugador3_id, pe.jugador4_id,
        ${[1, 2, 3, 4].map(n => `
        jt${n}.jugador_id AS jugador${n}_usuario_id,
        u${n}.nombre AS jugador${n}_nombre,
        u${n}.apellidos AS jugador${n}_apellidos,
        u${n}.nombre_alias AS jugador${n}_alias,
        u${n}.club AS jugador${n}_club,
        jt${n}.banda AS jugador${n}_banda`).join(',')}
      FROM partidas_dracula pe
      INNER JOIN jugador_torneo_dracula jt1 ON pe.jugador1_id = jt1.id
      INNER JOIN usuarios u1 ON jt1.jugador_id = u1.id
      LEFT JOIN jugador_torneo_dracula jt2 ON pe.jugador2_id = jt2.id AND pe.es_bye = FALSE
      LEFT JOIN usuarios u2 ON jt2.jugador_id = u2.id
      LEFT JOIN jugador_torneo_dracula jt3 ON pe.jugador3_id = jt3.id
      LEFT JOIN usuarios u3 ON jt3.jugador_id = u3.id
      LEFT JOIN jugador_torneo_dracula jt4 ON pe.jugador4_id = jt4.id
      LEFT JOIN usuarios u4 ON jt4.jugador_id = u4.id
      ${whereClause}
      ORDER BY pe.ronda, pe.mesa, pe.id
    `, params);

    const partidasFormateadas = partidas.map(p => {
      const formato = {
        id: p.id,
        torneo_id: p.torneo_id,
        ronda: p.ronda,
        mesa: p.mesa,
        nombre_partida: p.nombre_partida,
        es_bye: p.es_bye,
        resultado_pd: p.resultado_pd,
        resultado_confirmado: p.resultado_confirmado,
        created_at: p.created_at,
        fecha_partida: p.fecha_partida,
      };

      // Campos planos jugadorN_* (como hasta ahora, ampliado a 4 jugadores)
      const jugadores = [];
      [1, 2, 3, 4].forEach(n => {
        const presente = !!p[`jugador${n}_id`] && !!p[`jugador${n}_nombre`];
        formato[`jugador${n}_id`] = p[`jugador${n}_id`];
        formato[`jugador${n}_usuario_id`] = presente ? p[`jugador${n}_usuario_id`] : null;
        formato[`jugador${n}_nombre`] = presente ? p[`jugador${n}_nombre`] : null;
        formato[`jugador${n}_apellidos`] = presente ? p[`jugador${n}_apellidos`] : null;
        formato[`jugador${n}_alias`] = presente ? p[`jugador${n}_alias`] : null;
        formato[`jugador${n}_banda`] = presente ? p[`jugador${n}_banda`] : null;
        formato[`puntos_victoria_j${n}`] = p[`puntos_victoria_j${n}`] ?? 0;
        formato[`puntos_ronda_j${n}`] = p[`puntos_ronda_j${n}`] ?? 0;
        formato[`objetivos_cumplidos_j${n}`] = p[`objetivos_cumplidos_j${n}`] ?? 0;
        formato[`jugador${n}`] = presente ? { banda: p[`jugador${n}_banda`] || null, club: p[`jugador${n}_club`] || null } : null;

        if (presente) {
          jugadores.push({
            posicion: n,
            id: p[`jugador${n}_id`],
            usuario_id: p[`jugador${n}_usuario_id`],
            nombre: p[`jugador${n}_nombre`],
            apellidos: p[`jugador${n}_apellidos`],
            alias: p[`jugador${n}_alias`],
            club: p[`jugador${n}_club`],
            banda: p[`jugador${n}_banda`],
            puntos_victoria: p[`puntos_victoria_j${n}`] ?? 0,
            puntos_ronda: p[`puntos_ronda_j${n}`] ?? 0,
            objetivos_cumplidos: p[`objetivos_cumplidos_j${n}`] ?? 0
          });
        }
      });

      formato.jugadores = jugadores;            // lista de todos los jugadores de la mesa
      formato.num_jugadores = jugadores.length; // 1 = BYE, 2 = normal, 3-4 = multijugador
      return formato;
    });
    
    res.json(partidasFormateadas);
    
  } catch (error) {
    console.error('❌ Error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

// ======OBTENER PARTIDA ESPECÍFICA=======

router.get('/:torneoId/partidasTorneoDracula/:partidaId', verificarToken, async (req, res) => {
  try {
    const { torneoId, partidaId } = req.params;

    // pe.jugadorX_id = jugador_torneo_dracula.id (id de participación)
    const [partidas] = await pool.execute(`
      SELECT
        pe.*,
        jt1.jugador_id AS jugador1_usuario_id,
        jt2.jugador_id AS jugador2_usuario_id,
        u1.nombre AS jugador1_nombre,
        u1.apellidos AS jugador1_apellidos,
        u1.nombre_alias AS jugador1_alias,
        u2.nombre AS jugador2_nombre,
        u2.apellidos AS jugador2_apellidos,
        u2.nombre_alias AS jugador2_alias,
        jt1.banda AS jugador1_banda,
        jt1.nombre_banda AS jugador1_nombre_banda,
        jt2.banda AS jugador2_banda,
        jt2.nombre_banda AS jugador2_nombre_banda,
        jt3.jugador_id AS jugador3_usuario_id,
        jt4.jugador_id AS jugador4_usuario_id,
        u3.nombre AS jugador3_nombre,
        u3.apellidos AS jugador3_apellidos,
        u3.nombre_alias AS jugador3_alias,
        u4.nombre AS jugador4_nombre,
        u4.apellidos AS jugador4_apellidos,
        u4.nombre_alias AS jugador4_alias,
        jt3.banda AS jugador3_banda,
        jt4.banda AS jugador4_banda,
        ts.nombre_torneo
      FROM partidas_dracula pe
      INNER JOIN torneos_sistemas ts ON pe.torneo_id = ts.id
      LEFT JOIN jugador_torneo_dracula jt1 ON pe.jugador1_id = jt1.id
      LEFT JOIN jugador_torneo_dracula jt2 ON pe.jugador2_id = jt2.id
      LEFT JOIN usuarios u1 ON jt1.jugador_id = u1.id
      LEFT JOIN usuarios u2 ON jt2.jugador_id = u2.id
      LEFT JOIN jugador_torneo_dracula jt3 ON pe.jugador3_id = jt3.id
      LEFT JOIN jugador_torneo_dracula jt4 ON pe.jugador4_id = jt4.id
      LEFT JOIN usuarios u3 ON jt3.jugador_id = u3.id
      LEFT JOIN usuarios u4 ON jt4.jugador_id = u4.id
      WHERE pe.id = ? AND pe.torneo_id = ?
    `, [partidaId, torneoId]);

    if (partidas.length === 0) {
      return res.status(404).json(errorResponse('Partida no encontrada'));
    }

    res.json(successResponse('Partida obtenida exitosamente', { partida: partidas[0] }));

  } catch (error) {
    console.error('Error al obtener partida:', error);
    res.status(500).json(errorResponse('Error interno del servidor'));
  }
});

// ====== REGISTRAR PARTIDA========

router.put('/:torneoId/partidasTorneoDracula/:partidaId', verificarToken, async (req, res) => {
  try {
    const { partidaId, torneoId } = req.params;
    const userId = req.usuario.userId;

    const [partida] = await pool.execute(`
      SELECT 
        pe.id, pe.jugador1_id, pe.jugador2_id, pe.jugador3_id, pe.jugador4_id,
        pe.resultado_pd, pe.torneo_id, pe.ronda, pe.resultado_confirmado,
        pe.nombre_partida, pe.es_bye,
        ts.tipo_torneo, ts.estado,
        jt1.jugador_id AS usuario_j1, jt2.jugador_id AS usuario_j2,
        jt3.jugador_id AS usuario_j3, jt4.jugador_id AS usuario_j4
      FROM partidas_dracula pe
      INNER JOIN torneos_sistemas ts ON pe.torneo_id = ts.id
      LEFT JOIN jugador_torneo_dracula jt1 ON pe.jugador1_id = jt1.id
      LEFT JOIN jugador_torneo_dracula jt2 ON pe.jugador2_id = jt2.id
      LEFT JOIN jugador_torneo_dracula jt3 ON pe.jugador3_id = jt3.id
      LEFT JOIN jugador_torneo_dracula jt4 ON pe.jugador4_id = jt4.id
      WHERE pe.id = ? AND pe.torneo_id = ?
    `, [partidaId, torneoId]);
    
    if (partida.length === 0) {
      return res.status(404).json(errorResponse('Partida no encontrada'));
    }

    const p = partida[0];
    const posiciones = posicionesPartidaDracula(p);   // [1, 2], [1, 2, 3] o [1, 2, 3, 4]
    const esBye = posiciones.length < 2 || !!Number(p.es_bye);
    
    if (esBye) {
      return res.status(400).json(
        errorResponse('No se puede actualizar una partida BYE. La victoria automática ya está registrada.')
      );
    }

    if (Number(p.resultado_confirmado)) {
      return res.status(400).json(
        errorResponse('No se puede actualizar una partida con resultado confirmado. El organizador debe desconfirmar el resultado primero.')
      );
    }

    if (p.estado !== 'en_curso') {
      return res.status(400).json(errorResponse('El torneo debe estar en curso para registrar resultados'));
    }

    // Solo los jugadores de la mesa o un organizador
    const esJugadorDeLaMesa = posiciones.some(n => Number(p[`usuario_j${n}`]) === Number(userId));
    if (!esJugadorDeLaMesa && !(await esOrganizadorDelTorneo(pool, torneoId, userId))) {
      return res.status(403).json(errorResponse('Solo los jugadores de la mesa o un organizador pueden registrar el resultado'));
    }

    // PV obligatorios de cada jugador de la mesa
    const faltan = posiciones.filter(n => {
      const v = req.body[`puntos_victoria_j${n}`];
      return v === undefined || v === null || v === '';
    });
    if (faltan.length > 0) {
      return res.status(400).json(
        errorResponse(`Faltan los Puntos de Victoria de: ${faltan.map(n => `jugador ${n}`).join(', ')}`)
      );
    }

    const pv = {}, condiciones = {};
    posiciones.forEach(n => {
      pv[n] = entero(req.body[`puntos_victoria_j${n}`]);
      condiciones[n] = req.body[`condiciones_j${n}`] || {};
    });

    const { resultado, puntosRonda, objetivos } = calcularResultadoDracula(posiciones, pv, condiciones);

    // Se guardan las 4 posiciones (las que no están en la mesa quedan a 0)
    const valores = [];
    [1, 2, 3, 4].forEach(n => {
      valores.push(pv[n] || 0, puntosRonda[n] || 0, objetivos[n] || 0);
    });

    await pool.execute(`
      UPDATE partidas_dracula SET
        puntos_victoria_j1 = ?, puntos_ronda_j1 = ?, objetivos_cumplidos_j1 = ?,
        puntos_victoria_j2 = ?, puntos_ronda_j2 = ?, objetivos_cumplidos_j2 = ?,
        puntos_victoria_j3 = ?, puntos_ronda_j3 = ?, objetivos_cumplidos_j3 = ?,
        puntos_victoria_j4 = ?, puntos_ronda_j4 = ?, objetivos_cumplidos_j4 = ?,
        resultado_pd = ?, 
        resultado_confirmado = FALSE
      WHERE id = ?
    `, [...valores, resultado, partidaId]);
    
    res.status(200).json(
      successResponse('Partida registrada exitosamente (pendiente de confirmación)', {
        partidaId,
        resultado,
        puntosVictoria: pv,
        puntosRonda,
        objetivosCumplidos: objetivos
      })
    );
    
  } catch (error) {
    console.error('❌ Error al registrar partida:', error);
    const mensaje = manejarErrorDB(error);
    res.status(500).json(errorResponse(mensaje));
  }
});

// ====== CONFIRMAR RESULTADO INDIVIDUAL POR ORGANIZADOR ========

router.patch(['/:torneoId/partidasTorneoDracula/:partidaId/confirmar', '/:torneoId/partidasTorneoEpic/:partidaId/confirmar'], verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  let connection;
  
  try {
    connection = await pool.getConnection();
    const { torneoId, partidaId } = req.params;
    const { confirmar } = req.body;
    
    await connection.beginTransaction();
    
    // IDs de participación (jugador_torneo_dracula.id) y de usuario de las 4 posiciones
    const [verificacion] = await connection.execute(
      `SELECT 
        pe.*,
        jt1.jugador_id AS usuario_j1,
        jt2.jugador_id AS usuario_j2,
        jt3.jugador_id AS usuario_j3,
        jt4.jugador_id AS usuario_j4
      FROM torneos_sistemas ts
      INNER JOIN partidas_dracula pe ON pe.torneo_id = ts.id
      LEFT JOIN jugador_torneo_dracula jt1 ON pe.jugador1_id = jt1.id
      LEFT JOIN jugador_torneo_dracula jt2 ON pe.jugador2_id = jt2.id
      LEFT JOIN jugador_torneo_dracula jt3 ON pe.jugador3_id = jt3.id
      LEFT JOIN jugador_torneo_dracula jt4 ON pe.jugador4_id = jt4.id
      WHERE ts.id = ? AND pe.id = ?`,
      [torneoId, partidaId]
    );
    
    if (verificacion.length === 0) {
      await connection.rollback();
      connection.release();
      return res.status(404).json(errorResponse('Torneo o partida no encontrado'));
    }
    
    const partidaData = verificacion[0];
    const posiciones = posicionesPartidaDracula(partidaData);
    const esBye = posiciones.length < 2 || !!Number(partidaData.es_bye);
    
    if (confirmar && Number(partidaData.resultado_confirmado)) {
      await connection.rollback();
      connection.release();
      return res.status(400).json(errorResponse('Esta partida ya está confirmada'));
    }
    
    if (!confirmar && !Number(partidaData.resultado_confirmado)) {
      await connection.rollback();
      connection.release();
      return res.status(400).json(errorResponse('Esta partida no está confirmada'));
    }

    if (confirmar && !esBye && (!partidaData.resultado_pd || partidaData.resultado_pd === 'pendiente')) {
      await connection.rollback();
      connection.release();
      return res.status(400).json(errorResponse('La partida aún no tiene resultado'));
    }

    // Ganada / empatada / perdida de cada jugador de la mesa
    const balance = balancePartidaDracula(partidaData, posiciones, esBye);
    const signo = confirmar ? 1 : -1;

    for (const n of (esBye ? [1] : posiciones)) {
      const pv = Number(partidaData[`puntos_victoria_j${n}`]) || 0;
      const pr = Number(partidaData[`puntos_ronda_j${n}`]) || 0;
      const { gana, empata, pierde } = balance[n];

      // Totales en la inscripción (jugador_torneo_dracula.id)
      await connection.execute(`
        UPDATE jugador_torneo_dracula
        SET puntos_victoria = GREATEST(0, puntos_victoria + ?),
            puntos_ronda = GREATEST(0, puntos_ronda + ?)
        WHERE id = ? AND torneo_id = ?
      `, [signo * pv, signo * pr, partidaData[`jugador${n}_id`], torneoId]);

      if (confirmar) {
        // Clasificación (jugador_id = usuarios.id)
        await connection.execute(`
          INSERT INTO clasificacion_jugadores_dracula (
              torneo_id, jugador_id, partidas_jugadas, partidas_ganadas, 
              partidas_empatadas, partidas_perdidas, puntos_victoria_totales, 
              puntos_ronda_totales
            )
          VALUES (?, ?, 1, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            partidas_jugadas = partidas_jugadas + 1,
            partidas_ganadas = partidas_ganadas + VALUES(partidas_ganadas),       
            partidas_empatadas = partidas_empatadas + VALUES(partidas_empatadas), 
            partidas_perdidas = partidas_perdidas + VALUES(partidas_perdidas),
            puntos_victoria_totales = puntos_victoria_totales + VALUES(puntos_victoria_totales),
            puntos_ronda_totales = puntos_ronda_totales + VALUES(puntos_ronda_totales)
        `, [torneoId, partidaData[`usuario_j${n}`], gana, empata, pierde, pv, pr]);
      } else {
        await connection.execute(`
          UPDATE clasificacion_jugadores_dracula 
          SET 
            partidas_jugadas = GREATEST(0, partidas_jugadas - 1),
            partidas_ganadas = GREATEST(0, partidas_ganadas - ?),
            partidas_empatadas = GREATEST(0, partidas_empatadas - ?),
            partidas_perdidas = GREATEST(0, partidas_perdidas - ?),
            puntos_victoria_totales = GREATEST(0, puntos_victoria_totales - ?),
            puntos_ronda_totales = GREATEST(0, puntos_ronda_totales - ?)
          WHERE torneo_id = ? AND jugador_id = ?
        `, [gana, empata, pierde, pv, pr, torneoId, partidaData[`usuario_j${n}`]]);
      }
    }
   
    await connection.execute(
      'UPDATE partidas_dracula SET resultado_confirmado = ? WHERE id = ?',
      [confirmar, partidaId]
    );
    
    await connection.commit();
    connection.release();
    
    res.json(
      successResponse(
        confirmar 
          ? `✅ Resultado confirmado correctamente${esBye ? ' (BYE)' : ''}`
          : `⚠️ Resultado desconfirmado correctamente${esBye ? ' (BYE)' : ''}`, 
        { partidaId, confirmado: confirmar, esBye }
      )
    );
    
  } catch (error) {
    console.error('❌ Error al confirmar resultado:', error);
    
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Error en rollback:', rollbackError.message);
      }
      
      try {
        connection.release();
      } catch (releaseError) {
        console.error('Error al liberar conexión:', releaseError.message);
      }
    }
    
    res.status(500).json(errorResponse('Error al confirmar resultado'));
  }
});

// ======= OBTENER EMPAREJAMIENTOS DE RONDA INDIVIDUALES (GET) =======

router.get('/:torneoId/obtenerEmparejamientosIndividuales', verificarToken, async (req, res) => {
  try {
    const { torneoId } = req.params;
    const { ronda } = req.query;
    
    let whereClause = 'WHERE pe.torneo_id = ?';
    let params = [torneoId];
    
    if (ronda) {
      whereClause += ' AND pe.ronda = ?';
      params.push(ronda);
    }

    const queryConJoins = `
      SELECT 
        pe.*,
        jte1.jugador_id as jugador1_usuario_id,
        jte2.jugador_id as jugador2_usuario_id,
        u1.nombre as jugador1_nombre,
        u1.apellidos as jugador1_apellidos,
        u2.nombre as jugador2_nombre,
        u2.apellidos as jugador2_apellidos,
        jte3.jugador_id as jugador3_usuario_id,
        jte4.jugador_id as jugador4_usuario_id,
        u3.nombre as jugador3_nombre,
        u3.apellidos as jugador3_apellidos,
        u4.nombre as jugador4_nombre,
        u4.apellidos as jugador4_apellidos
      FROM partidas_dracula pe
      INNER JOIN jugador_torneo_dracula jte1 ON pe.jugador1_id = jte1.id
      LEFT JOIN jugador_torneo_dracula jte2 ON pe.jugador2_id = jte2.id AND pe.es_bye = FALSE
      INNER JOIN usuarios u1 ON jte1.jugador_id = u1.id
      LEFT JOIN usuarios u2 ON jte2.jugador_id = u2.id
      LEFT JOIN jugador_torneo_dracula jte3 ON pe.jugador3_id = jte3.id
      LEFT JOIN jugador_torneo_dracula jte4 ON pe.jugador4_id = jte4.id
      LEFT JOIN usuarios u3 ON jte3.jugador_id = u3.id
      LEFT JOIN usuarios u4 ON jte4.jugador_id = u4.id
      ${whereClause}
      ORDER BY pe.mesa, pe.id
    `;
    
    const [partidasConJoins] = await pool.execute(queryConJoins, params);
    
    res.json(partidasConJoins);
    
  } catch (error) {
    console.error('❌ ERROR COMPLETO:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

// ======= GUARDAR EMPAREJAMIENTOS DE RONDA  INDIVIDUAL (POST) =======

router.post('/:torneoId/guardarEmparejamientosIndividuales', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  const connection = await pool.getConnection();
  
  try {
    const { torneoId } = req.params;
    const { emparejamientos, ronda } = req.body;
    
    if (!emparejamientos || !Array.isArray(emparejamientos)) {
      throw new Error('emparejamientos debe ser un array');
    }
    
    if (!ronda) {
      throw new Error('ronda es requerida');
    }
    
    await connection.beginTransaction();
    
    // Eliminar emparejamientos existentes de esta ronda
    await connection.execute(
      'DELETE FROM partidas_dracula WHERE torneo_id = ? AND ronda = ?',
      [torneoId, ronda]
    );

    // usuarios.id → jugador_torneo_dracula.id
    const [inscritos] = await connection.execute(
      'SELECT id, jugador_id FROM jugador_torneo_dracula WHERE torneo_id = ?',
      [torneoId]
    );
    const participacionDe = new Map(inscritos.map(i => [Number(i.jugador_id), i.id]));

    const noInscritos = [];
    
    // Insertar nuevos emparejamientos (mesas de 1 a 4 jugadores; 1 = BYE)
    for (const partida of emparejamientos) {
      const ids = [];
      for (const n of [1, 2, 3, 4]) {
        const usuarioId = partida[`jugador${n}_id`];
        if (!usuarioId) continue;
        const participacion = participacionDe.get(Number(usuarioId));
        if (!participacion) { noInscritos.push(usuarioId); continue; }
        if (!ids.includes(participacion)) ids.push(participacion);
      }

      if (ids.length === 0) {
        console.error(`❌ Mesa ${partida.mesa}: ningún jugador inscrito`);
        continue;
      }

      const es_bye = ids.length === 1;
      
      await connection.execute(`
        INSERT INTO partidas_dracula (
          torneo_id, jugador1_id, jugador2_id, jugador3_id, jugador4_id,
          ronda, mesa, nombre_partida, es_bye, resultado_pd,
          puntos_victoria_j1, puntos_victoria_j2, puntos_victoria_j3, puntos_victoria_j4,
          puntos_ronda_j1, puntos_ronda_j2, puntos_ronda_j3, puntos_ronda_j4,
          objetivos_cumplidos_j1, objetivos_cumplidos_j2, objetivos_cumplidos_j3, objetivos_cumplidos_j4,
          resultado_confirmado
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, FALSE)
      `, [
        torneoId,
        ids[0], ids[1] || null, ids[2] || null, ids[3] || null,
        ronda,
        partida.mesa || null,
        partida.nombre_partida || 'Partida sin nombre',
        es_bye,
        es_bye ? 'victoria_j1' : 'pendiente',
        es_bye ? PV_BYE_DRACULA : 0,
        es_bye ? PR_BYE_DRACULA : 0
      ]);
    }

    if (noInscritos.length > 0) {
      throw new Error(`Jugadores no inscritos en el torneo: ${[...new Set(noInscritos)].join(', ')}`);
    }
    
    // Actualizar ronda_actual del torneo
    await connection.execute(
      'UPDATE torneos_sistemas SET ronda_actual = ? WHERE id = ?',
      [ronda, torneoId]
    );
    
    await connection.commit();
    
    res.json({
      success: true,
      message: 'Emparejamientos guardados correctamente',
      ronda: ronda,
      total: emparejamientos.length
    });
    
  } catch (error) {
    await connection.rollback();
    console.error('❌ ERROR al guardar emparejamientos:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  } finally {
    connection.release();
  }
});

// ======ELIMINAR PARTIDA======

router.delete('/:torneoId/partidasTorneoDracula/:partidaId', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId, partidaId } = req.params;
    
    // Verificar que la partida existe y permisos
    const [partidaExistente] = await pool.execute(`
      SELECT pe.*, ts.created_by
      FROM partidas_dracula pe
      JOIN torneos_sistemas ts ON pe.torneo_id = ts.id
      WHERE pe.id = ? AND pe.torneo_id = ?
    `, [partidaId, torneoId]);
    
    if (partidaExistente.length === 0) {
      return res.status(404).json(
        errorResponse('Partida no encontrada')
      );
    }
    
    const partida = partidaExistente[0];
    
    
    // Eliminar la partida
    await pool.execute('DELETE FROM partidas_dracula WHERE id = ?', [partidaId]);
    
    res.json(
      successResponse('Partida eliminada exitosamente')
    );
    
  } catch (error) {
    console.error('Error al eliminar partida:', error);
    const mensaje = manejarErrorDB(error);
    res.status(500).json(errorResponse(mensaje));
  }
});

//=======OBTENER CLASIFICACION=========

router.get('/:torneoId/obtenerClasificacionIndividual', async (req, res) =>{

  try {

     const { torneoId } = req.params;

        const [clasificacion] = await pool.execute(`
            SELECT 
                cje.id,
                cje.jugador_id,
                cje.partidas_ganadas,
                cje.partidas_empatadas,
                cje.partidas_perdidas,
                u.nombre as jugador_nombre,
                u.apellidos as jugador_apellidos,
                u.club,
                jte.banda,
                jte.nombre_banda,
                jte.banda AS ejercito,
                COALESCE(cje.partidas_jugadas, 0) as partidas_jugadas,
                 COALESCE(cje.partidas_ganadas, 0) as jugador_partidas_ganadas,
                COALESCE(cje.partidas_empatadas, 0) as jugador_partidas_empatadas,
                COALESCE(cje.partidas_perdidas, 0) as jugador_partidas_perdidas,
                COALESCE(cje.puntos_victoria_totales, 0) as puntos_victoria_totales,
                COALESCE(cje.puntos_ronda_totales, 0) as puntos_ronda_totales,
                COALESCE(cje.puntos_ronda_totales, 0) as puntos_masacre_totales
              FROM clasificacion_jugadores_dracula cje
                INNER JOIN usuarios u 
                  ON cje.jugador_id = u.id
                LEFT JOIN jugador_torneo_dracula jte
                  ON cje.jugador_id = jte.jugador_id
                  AND cje.torneo_id = jte.torneo_id 
              WHERE cje.torneo_id = ?
              -- Clasificación Drácula: Puntos de Ronda y, a igualdad, Puntos de Victoria
              ORDER BY puntos_ronda_totales DESC, puntos_victoria_totales DESC, u.nombre ASC
        `, [torneoId]);


        res.json(successResponse('La clasificación obtenida es: ',  clasificacion))

  }catch(error){
        console.error('❌ Error COMPLETO al obtener la clasificación:', error);
        console.error('Error message:', error.message);
        console.error('Error code:', error.code);
        res.status(500).json(errorResponse('Error al obtener la clasificación'));
  }
})

// ======= ENDPOINTS PARA CORREOS - DRACULA =======

// ======= OBTENER JUGADORES PARA CORREOS (INDIVIDUAL) =======

router.get('/:torneoId/jugadores-correos', verificarToken, verificarOrganizadorTorneo, async (req, res) => {

    try {
        const { torneoId } = req.params;

        // Verificar que el usuario es uno de los organizadores del torneo
         const [torneo] = await pool.query(
            `SELECT 
              created_by
            FROM torneos_sistemas 
            WHERE id = ?`,
            [torneoId]
          );

        if (torneo.length === 0) {
            return res.status(404).json(errorResponse('Torneo no encontrado'));
        }

        // Obtener jugadores con su email
        const [jugadores] = await pool.execute(`
            SELECT DISTINCT
                u.id,
                u.nombre,
                u.apellidos,
                u.email,
                CONCAT(u.nombre, ' ', u.apellidos) as nombre_completo,
                u.nombre_alias,
                jtd.banda,
                jtd.nombre_banda
            FROM jugador_torneo_dracula jtd
            INNER JOIN usuarios u ON jtd.jugador_id = u.id
            ORDER BY u.nombre, u.apellidos
        `, [torneoId]);

        res.json(successResponse('Jugadores obtenidos', jugadores));

    } catch (error) {
        console.error('Error al obtener jugadores para correos:', error);
        res.status(500).json(errorResponse('Error al obtener jugadores'));
    }
});

// ======= ENVIAR CORREOS A PARTICIPANTES =======

router.post('/:torneoId/enviar-correo', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
    const connection = await pool.getConnection();

    try {
        const { torneoId } = req.params;
        const { destinatarios, asunto, mensaje, tipoTorneo } = req.body;

        // Verificar que el usuario es el organizador del torneo
          const [torneo] = await pool.query(
            `SELECT
              id,
              tipo_torneo,
              nombre_torneo,
              created_by
            FROM torneos_sistemas 
            WHERE id = ?`,
            [torneoId]
          );

        if (torneo.length === 0) {
            return res.status(404).json(errorResponse('Torneo no encontrado'));
        }

        // Validaciones
        if (!destinatarios || destinatarios.length === 0) {
            return res.status(400).json(errorResponse('Debes seleccionar al menos un destinatario'));
        }

        if (!asunto || !mensaje) {
            return res.status(400).json(errorResponse('El asunto y el mensaje son obligatorios'));
        }

        const [organizadores] = await pool.execute(
          `SELECT 
            torg.id as organizador_id,
            torg.torneo_id,
            torg.usuario_id,
            u.nombre,
            u.apellidos,
            u.nombre_alias,
            u.email,
            u.estado_cuenta
          FROM organizadores_torneos torg
          INNER JOIN usuarios u ON torg.usuario_id = u.id
          WHERE torg.torneo_id = ?
          ORDER BY torg.fecha_asignacion ASC`,
          [torneoId]
        );

        if(organizadores.length === 0){
          return res.status(400).json(errorResponse('No hay organizadores asignados para este torneo'));
        }

        // Remitente: el organizador que envía el correo (si no, el primero)
        const organizadorPrincipal =
          organizadores.find(o => Number(o.usuario_id) === Number(req.usuario.userId)) || organizadores[0];
        const datosOrganizador = {
            nombre: organizadorPrincipal.nombre,
            apellidos: organizadorPrincipal.apellidos,
            nombre_completo: organizadorPrincipal.nombre_alias || `${organizadorPrincipal.nombre || ''} ${organizadorPrincipal.apellidos || ''}`.trim(),
            email: organizadorPrincipal.email
        };

        const nombreTorneo = torneo[0].nombre_torneo;
        const tipoJuego = 'DRACULA';
        let emails = [];

            // Para torneos individuales, obtener emails de jugadores
            const [jugadores] = await pool.query(`
                SELECT DISTINCT 
                    u.email, 
                    u.nombre,
                    u.apellidos,
                    CONCAT(u.nombre, ' ', u.apellidos) as nombre_completo
                FROM jugador_torneo_dracula jtd
                INNER JOIN usuarios u ON jtd.jugador_id = u.id
                WHERE jtd.torneo_id = ? 
                AND u.id IN (?)
            `, [torneoId, destinatarios]);

            emails = jugadores.map(j => ({
                email: j.email,
                nombre: j.nombre_completo
            }));
        

        if (emails.length === 0) {
            return res.status(400).json(errorResponse('No se encontraron destinatarios válidos'));
        }

        const enviosExitosos = [];
        const enviosFallidos = [];

        // Enviar correos
        for (const destinatario of emails) {
            
            const resultado = await emailTorneo.enviarCorreoParticipantes({
                email: destinatario.email,
                nombre: destinatario.nombre,
                nombreTorneo: nombreTorneo,
                tipoJuego: tipoJuego,
                asunto: asunto,
                mensaje: mensaje,
                nombreEquipo: destinatario.equipo || null,
                organizador: datosOrganizador
            });

            if (resultado.success) {
                enviosExitosos.push(destinatario.email);
            } else {
                enviosFallidos.push(destinatario.email);
                console.error(`❌ Error enviando a ${destinatario.email}:`, resultado.error);
            }
        }

        // Registrar el envío en logs (opcional)
        try {
            await pool.query(`
                INSERT INTO logs_correos_torneos 
                (torneo_id, sistema_juego, asunto, mensaje, destinatarios_exitosos, destinatarios_fallidos, tipo_torneo, fecha)
                VALUES (?, 'DRACULA', ?, ?, ?, ?, ?, NOW())
            `, [
                torneoId,
                asunto,
                mensaje,
                enviosExitosos.length,
                enviosFallidos.length,
                tipoTorneo || null
            ]);
        } catch (logError) {
            console.error('⚠️ Error al registrar log (no crítico):', logError);
        }

        const mensajeRespuesta = enviosFallidos.length === 0
            ? `✅ Todos los correos enviados correctamente (${enviosExitosos.length})`
            : `⚠️ Correos enviados: ${enviosExitosos.length} exitosos, ${enviosFallidos.length} fallidos`;

        res.json(successResponse(mensajeRespuesta, {
            exitosos: enviosExitosos.length,
            fallidos: enviosFallidos.length,
            detalles: {
                enviosExitosos,
                enviosFallidos
            }
        }));

    } catch (error) {
        console.error('❌ Error al enviar correos:', error);
        res.status(500).json(errorResponse('Error al enviar los correos'));
    } finally {
        connection.release();
    }
});

//===============================================================================
//===============================================================================

// =====DESCARGAR PDF DE BASES DEL TORNEO=====

router.get('/:torneoId/bases-pdf', async (req, res) => {
  try {
    const { torneoId } = req.params;
    
    const [result] = await pool.execute(
      'SELECT bases_torneo, bases_nombre FROM torneos_sistemas WHERE id = ?',
      [torneoId]
    );
    
    if (result.length === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }
    
    const torneo = result[0];
    
    if (!torneo.bases_torneo) {
      return res.status(404).json(errorResponse('Este torneo no tiene bases en PDF'));
    }
    
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${torneo.bases_nombre || 'bases_torneo.pdf'}"`);
    res.send(torneo.bases_torneo);
    
  } catch (error) {
    console.error('❌ Error al descargar PDF:', error);
    res.status(500).json(errorResponse('Error al descargar el PDF'));
  }
});

// =====MOSTRAR / OCULTAR LAS LISTAS (ORGANIZADORES)=====
// Columna listas_ocultas_saga (solo cuenta ANTES de empezar el torneo):
//   0 → cualquiera puede verlas ya · 1 → solo el propio jugador y los organizadores
// Con el torneo en curso o finalizado las listas son públicas siempre.

router.put('/:torneoId/listasVisibles', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId } = req.params;
    const visibles = req.body.visibles === true || req.body.visibles === 1 || req.body.visibles === '1' || req.body.visibles === 'true';

    const [r] = await pool.execute(
      `UPDATE torneos_sistemas SET listas_ocultas_saga = ? WHERE id = ? AND sistema = 'DRACULA'`,
      [visibles ? 0 : 1, torneoId]
    );
    if (r.affectedRows === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    res.json(successResponse(visibles ? 'Listas visibles para todos' : 'Listas ocultas', { listas_visibles: visibles ? 1 : 0, listas_ocultas_saga: visibles ? 0 : 1 }));
  } catch (error) {
    console.error('❌ Error al cambiar la visibilidad de las listas:', error);
    res.status(500).json(errorResponse('Error al cambiar la visibilidad de las listas'));
  }
});

// =====VER / DESCARGAR PDF DE LISTA DE UN JUGADOR=====
// Públicas siempre con el torneo empezado (en_curso o finalizado); antes, si el organizador las ha mostrado.
// El propio jugador y los organizadores la ven siempre (token opcional en la cabecera).
// ?ver=1 → se abre en el navegador; sin parámetro → se descarga

router.get('/:torneoId/listasEjercitos-pdf/:jugadorId', async (req, res) => {
  try {
    const { torneoId, jugadorId } = req.params;

    const [result] = await pool.execute(`
      SELECT jt.lista_ejercito, jt.lista_nombre, ts.estado, (COALESCE(ts.listas_ocultas_saga, 1) = 0) AS listas_visibles
      FROM jugador_torneo_dracula jt
      INNER JOIN torneos_sistemas ts ON ts.id = jt.torneo_id
      WHERE jt.torneo_id = ? AND jt.jugador_id = ?
    `, [torneoId, jugadorId]);

    if (result.length === 0) {
      return res.status(404).json(errorResponse('Inscripción no encontrada'));
    }

    const { lista_ejercito, lista_nombre, estado, listas_visibles } = result[0];
    // Con el torneo empezado son públicas sí o sí; antes, solo si el organizador las ha mostrado
    const publica = ['en_curso', 'finalizado'].includes(estado) || Number(listas_visibles) === 1;

    if (!publica) {
      let userId = null;
      const authHeader = req.headers['authorization'];
      if (authHeader) {
        try {
          userId = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET).userId;
        } catch (err) {
          userId = null;
        }
      }

      let permitido = false;
      if (userId) {
        if (Number(userId) === Number(jugadorId)) {
          permitido = true;
        } else {
          const [org] = await pool.execute(
            `SELECT 1 FROM torneos_sistemas WHERE id = ? AND created_by = ?
             UNION
             SELECT 1 FROM organizadores_torneos WHERE torneo_id = ? AND usuario_id = ?
             LIMIT 1`,
            [torneoId, userId, torneoId, userId]
          );
          permitido = org.length > 0;
        }
      }

      if (!permitido) {
        return res.status(403).json(
          errorResponse('Las listas se podrán ver cuando empiece el torneo')
        );
      }
    }

    if (!lista_ejercito) {
      return res.status(404).json(errorResponse('Este jugador no ha subido su lista'));
    }

    const nombre = (lista_nombre || 'lista.pdf').replace(/"/g, '');
    const modo = req.query.ver ? 'inline' : 'attachment';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${modo}; filename="${encodeURIComponent(nombre)}"`);
    res.send(lista_ejercito);

  } catch (error) {
    console.error('❌ Error al descargar la lista:', error);
    res.status(500).json(errorResponse('Error al descargar la lista'));
  }
});



export default router;