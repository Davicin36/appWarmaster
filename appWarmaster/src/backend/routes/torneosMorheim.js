import express from 'express';
import crypto from 'crypto'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken';
import multer from 'multer';
import cloudinary from 'cloudinary'
import { pool, executeCrossTransaction } from '../config/bd.js';
import { enviarInvitarJugador }  from '../utils/emailInvitarTorneoInd.js';
import { enviarInvitacionOrganizadorNoRegistrado, enviarInvitacionOrganizadorRegistrado } from '../utils/emailInvitarOrganizador.js'; 
import  { emailTorneo }  from '../utils/emailComunicaciones.js';
import { actualizarEloAutomatico } from '../utilsRanking/calculoAutoRanking.js';
import { rankingActivo } from '../utilsRanking/configRanking.js';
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

//========================
//RUTAS TORNEOS MORDHEIM
//========================

// Las misiones (partida_ronda_X) son secretas hasta que el torneo empieza.
// Solo las ven antes los organizadores del torneo.
const ocultarEscenariosSiPendiente = (torneo, userId) => {
  const esOrganizador =
    Number(torneo.created_by) === Number(userId) ||
    Number(torneo.es_coorganizador) === 1;

  if (torneo.estado === 'pendiente' && !esOrganizador) {
    for (let r = 1; r <= 5; r++) torneo[`partida_ronda_${r}`] = null;
  }
  return torneo;
};

//=====OBTENER TORNEOS CON PAGINACIÓN=====

router.get('/obtenerTorneos', async (req, res) => {
  try {
    console.log('📥 GET /api/torneosMorheim/obtenerTorneos');
    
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
    
    let whereClause = 'WHERE ts.sistema = "MORDHEIM"';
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
        ts.puntos_ejercito,
        ts.participantes_max,
        ts.estado,
        ts.partida_ronda_1,
        ts.partida_ronda_2,
        ts.partida_ronda_3,
        ts.partida_ronda_4,
        ts.partida_ronda_5,
        ts.bases_nombre,
        ts.base_tamaño,
        ts.created_by,
        ts.created_at,
        u.nombre as creador_nombre,
        u.apellidos as creador_apellidos,
        u.club as creador_club,
        COUNT(DISTINCT jtm.id) as total_participantes,
        MAX(CASE WHEN jtm.jugador_id = ? THEN 1 ELSE 0 END) as usuario_inscrito,
        MAX(CASE WHEN co.usuario_id = ? THEN 1 ELSE 0 END) as es_coorganizador
      FROM torneos_sistemas ts 
      LEFT JOIN usuarios u ON ts.created_by = u.id 
      LEFT JOIN jugador_torneo_morheim jtm ON ts.id = jtm.torneo_id
      LEFT JOIN organizadores_torneos co ON ts.id = co.torneo_id
      ${whereClause}
      GROUP BY ts.id
      ORDER BY ts.created_at DESC
      LIMIT ? OFFSET ?
    `, queryParams);
    
    // Query para contar total
    let countParams = [];
    let countWhereClause = 'WHERE ts.sistema = "MORDHEIM"';
    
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
        torneosMorheim: torneos.map(t => ocultarEscenariosSiPendiente(t, userId)),
        paginacion: {
          paginaActual: parseInt(page),
          totalPaginas: totalPages,
          totalRegistros: total,
          registrosPorPagina: limitNum
        }
      })
    );
    
  } catch (error) {
    console.error('❌ Error al obtener torneos Mordheim:', error);
    res.status(500).json(errorResponse('Error interno del servidor'));
  }
});

//=====OBTENER TORNEO ESPECIFICO=====

router.get('/torneo/:torneoId', async (req, res) => {
  try {
    const { torneoId } = req.params;
    
    console.log(`📖 GET /torneo/${torneoId}`);
    
    let userId = null;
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
        ts.puntos_ejercito,
        ts.participantes_max,
        ts.estado,
        ts.listas_ocultas_saga,
        (COALESCE(ts.listas_ocultas_saga, 1) = 0) AS listas_visibles,
        ts.partida_ronda_1,
        ts.partida_ronda_2,
        ts.partida_ronda_3,
        ts.partida_ronda_4,
        ts.partida_ronda_5,
        ts.bases_nombre,
        ts.base_tamaño,
        ts.created_by,
        ts.created_at,
        u.nombre as creador_nombre,
        u.apellidos as creador_apellidos,
        u.email as creador_email,
        u.club as creador_club,
        COUNT(DISTINCT CASE WHEN ts.tipo_torneo = 'Individual' THEN jtm.id ELSE NULL END) as total_participantes,
        MAX(CASE WHEN jtm.jugador_id = ? THEN 1 ELSE 0 END) as usuario_inscrito,
        MAX(CASE WHEN co.usuario_id = ? THEN 1 ELSE 0 END) as es_coorganizador
      FROM torneos_sistemas ts 
      LEFT JOIN usuarios u ON ts.created_by = u.id 
      LEFT JOIN jugador_torneo_morheim jtm ON ts.id = jtm.torneo_id
      LEFT JOIN organizadores_torneos co ON ts.id = co.torneo_id
      WHERE ts.id = ? AND ts.sistema="MORDHEIM"
      GROUP BY ts.id
    `, [userId, userId, torneoId]);
    
    if (torneos.length === 0) {
      return res.status(404).json(
        errorResponse('Torneo no encontrado')
      );
    }
    
    const torneo = ocultarEscenariosSiPendiente(torneos[0], userId);
    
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
      puntos_ejercito: puntos_ejercito_raw,
      participantes_max: participantes_max_raw,
      estado = 'pendiente',
      partida_ronda_1,
      partida_ronda_2,
      partida_ronda_3,
      partida_ronda_4,
      partida_ronda_5,
      organizadores_emails: organizadores_raw
    } = req.body;

    const rondas_max = parseInt(rondas_max_raw);
    const puntos_ejercito = parseInt(puntos_ejercito_raw);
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
      'puntos_ejercito',
      'participantes_max',
      'partida_ronda_1',
      'partida_ronda_2',
      'partida_ronda_3'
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

    if (puntos_ejercito < 250 || puntos_ejercito > 1000) {
      return res.status(400).json(
        errorResponse('Los puntos de ejercit deben estar entre 250 y 1000')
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
    
    let basesPdf = null;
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
              folder: 'torneos_morheim',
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
        'MORDHEIM',
        tipo_torneo,
        null,
        rondas_max, 
        fecha_inicio, 
        fecha_fin || null, 
        ubicacion || null, 
        imagenUrl,
        0,
        puntos_ejercito,
        participantes_max,
        0,
        estado,
        partida_ronda_1,
        partida_ronda_2,
        partida_ronda_3,
        partida_ronda_4 || null,
        partida_ronda_5 || null,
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
              sistema: 'MORDHEIM'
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
              sistema: 'MORDHEIM'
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
        errorResponse('Ya existe un torneo con ese nombre')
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
      puntos_ejercito,
      participantes_max,
      estado,
      partida_ronda_1,
      partida_ronda_2,
      partida_ronda_3,
      partida_ronda_4,
      partida_ronda_5,
      eliminar_pdf,
      eliminar_imagen  // ⬅️ NUEVO
    } = req.body;
        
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

    if (puntos_ejercito && (puntos_ejercito < 250 || puntos_ejercito > 1000)) {
      return res.status(400).json(
        errorResponse('Los puntos de ejército deben estar entre 250 y 1000')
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
          folder: 'torneos_morheim',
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
    if (puntos_ejercito !== undefined) {
      camposActualizar.push('puntos_ejercito = ?');
      valores.push(puntos_ejercito);
    }

    if (participantes_max !== undefined) {
      camposActualizar.push('participantes_max = ?');
      valores.push(participantes_max);
    }

    if (estado !== undefined) {
      camposActualizar.push('estado = ?');
      valores.push(estado);
    }

    // Partidas por ronda
    if (partida_ronda_1 !== undefined) {
      camposActualizar.push('partida_ronda_1 = ?');
      valores.push(partida_ronda_1);
    }
    if (partida_ronda_2 !== undefined) {
      camposActualizar.push('partida_ronda_2 = ?');
      valores.push(partida_ronda_2);
    }
    if (partida_ronda_3 !== undefined) {
      camposActualizar.push('partida_ronda_3 = ?');
      valores.push(partida_ronda_3);
    }
    if (partida_ronda_4 !== undefined) {
      camposActualizar.push('partida_ronda_4 = ?');
      valores.push(partida_ronda_4);
    }
    if (partida_ronda_5 !== undefined) {
      camposActualizar.push('partida_ronda_5 = ?');
      valores.push(partida_ronda_5);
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
        u.estado_cuenta,
        u.password
      FROM organizadores_torneos torg
      INNER JOIN usuarios u ON torg.usuario_id = u.id
      WHERE torg.torneo_id = ?
      ORDER BY torg.fecha_asignacion ASC`,
      [torneoId]
    );

    // Procesar organizadores (password solo se usa para detectar invitaciones, no se devuelve)
    const organizadoresConInfo = organizadores.map(org => {
      const esCreador = Number(org.usuario_id) === Number(creadorId);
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
    // Permisos: ya comprobados por verificarOrganizadorTorneo (creador, coorganizadores y superadmin)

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
              sistema: 'MORDHEIM'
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
              sistema: 'MORDHEIM'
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
    // Permisos: ya comprobados por verificarOrganizadorTorneo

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
          sistema: 'MORDHEIM'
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
          sistema: 'MORDHEIM'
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

// ==========================================
// INSCRIPCIONES - MORDHEIM
// ==========================================
//
// valor_banda y cantidad_minis de la inscripción son los valores INICIALES:
//  - Si el jugador no los envía: valor_banda = máximo del torneo (puntos_ejercito), minis = 0
//  - valor_banda nunca puede superar el máximo del torneo
//  - Se usan para el desempate mientras el jugador no tenga partidas confirmadas
// ==========================================

/**
 * Valida y normaliza valor_banda / cantidad_minis.
 * Devuelve { error } o { valorBanda, minis } (null = no se envió).
 */
const validarDatosBanda = (valor_banda, cantidad_minis, puntosMaxTorneo) => {
  const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

  let valorBanda = null;
  if (!vacio(valor_banda)) {
    valorBanda = parseInt(valor_banda, 10);
    if (Number.isNaN(valorBanda) || valorBanda < 0) {
      return { error: 'El valor de banda no es válido' };
    }
    if (puntosMaxTorneo > 0 && valorBanda > puntosMaxTorneo) {
      return { error: `El valor de banda no puede superar ${puntosMaxTorneo} (máximo del torneo)` };
    }
  }

  let minis = null;
  if (!vacio(cantidad_minis)) {
    minis = parseInt(cantidad_minis, 10);
    if (Number.isNaN(minis) || minis < 0) {
      return { error: 'La cantidad de minis no es válida' };
    }
  }

  return { valorBanda, minis };
};

// ======INSCRIBIRSE EN TORNEO=====

router.post('/:torneoId/inscripcion', verificarToken, upload.single('lista_ejercito'), async (req, res) => {
  try {
    const { torneoId } = req.params;
    const usuarioId = req.usuario.userId;
    const { nombre_ejercito, banda, cantidad_minis, valor_banda } = req.body;

    if (!nombre_ejercito || !nombre_ejercito.trim()) {
      return res.status(400).json(errorResponse('El nombre de la banda es obligatorio'));
    }

    if (!banda || !banda.trim()) {
      return res.status(400).json(errorResponse('La banda es obligatoria'));
    }

    // Torneo de Mordheim, con su máximo de puntos y plazas
    const [torneos] = await pool.execute(
      `SELECT nombre_torneo, puntos_ejercito, estado, participantes_max
       FROM torneos_sistemas
       WHERE id = ? AND sistema = 'MORDHEIM'`,
      [torneoId]
    );

    if (torneos.length === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const torneo = torneos[0];
    const puntosMaxTorneo = Number(torneo.puntos_ejercito) || 0;

    if (torneo.estado !== 'pendiente') {
      return res.status(400).json(errorResponse('Las inscripciones están cerradas: el torneo ya ha empezado'));
    }

    // Validar valor de banda y minis
    const datosBanda = validarDatosBanda(valor_banda, cantidad_minis, puntosMaxTorneo);
    if (datosBanda.error) {
      return res.status(400).json(errorResponse(datosBanda.error));
    }

    // Si no los envía: máximo del torneo y 0 minis
    const valorBandaInicial = datosBanda.valorBanda ?? puntosMaxTorneo;
    const minisIniciales = datosBanda.minis ?? 0;

    // ¿Ya inscrito?
    const [inscripcionExistente] = await pool.execute(
      'SELECT id FROM jugador_torneo_morheim WHERE torneo_id = ? AND jugador_id = ?',
      [torneoId, usuarioId]
    );

    if (inscripcionExistente.length > 0) {
      return res.status(400).json(errorResponse('Ya estás inscrito en este torneo'));
    }

    // ¿Quedan plazas?
    if (torneo.participantes_max) {
      const [[{ total }]] = await pool.execute(
        'SELECT COUNT(*) AS total FROM jugador_torneo_morheim WHERE torneo_id = ?',
        [torneoId]
      );
      if (total >= torneo.participantes_max) {
        return res.status(400).json(errorResponse('El torneo está completo'));
      }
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

    const [resultado] = await pool.execute(
      `INSERT INTO jugador_torneo_morheim (
        torneo_id,
        jugador_id,
        nombre_ejercito,
        banda,
        lista_ejercito,
        lista_nombre,
        lista_tamaño,
        pagado,
        puntos_victoria,
        cantidad_minis,
        valor_banda
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [
        torneoId,
        usuarioId,
        nombre_ejercito.trim(),
        banda.trim(),
        listaEjercito,
        listaNombre,
        listaTamaño,
        minisIniciales,
        valorBandaInicial
      ]
    );

    console.log(`✅ Usuario ${usuarioId} inscrito en torneo ${torneoId} (banda ${valorBandaInicial}, minis ${minisIniciales})`);

    res.json(
      successResponse('Inscripción realizada exitosamente', {
        inscripcionId: resultado.insertId,
        torneoId,
        torneoNombre: torneo.nombre_torneo,
        usuarioId,
        nombre_ejercito: nombre_ejercito.trim(),
        banda: banda.trim(),
        cantidad_minis: minisIniciales,
        valor_banda: valorBandaInicial,
        tiene_lista_pdf: !!req.file
      })
    );

  } catch (error) {
    console.error('❌ Error al inscribirse:', error);

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json(errorResponse('Ya estás inscrito en este torneo'));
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
        jtm.id,
        jtm.torneo_id,
        jtm.jugador_id,
        jtm.nombre_ejercito,
        jtm.cantidad_minis,
        jtm.valor_banda,
        jtm.banda,
        jtm.lista_nombre,
        jtm.lista_tamaño,
        jtm.created_at,
        ts.puntos_ejercito AS puntos_max_torneo
      FROM jugador_torneo_morheim jtm
      INNER JOIN torneos_sistemas ts ON ts.id = jtm.torneo_id
      WHERE jtm.torneo_id = ? AND jtm.jugador_id = ?
    `, [torneoId, jugadorId]);

    // No inscrito no es un error: el formulario se queda en modo "nueva inscripción"
    if (inscripcion.length === 0) {
      return res.json(successResponse('Sin inscripción', null));
    }

    res.json(successResponse('Inscripción obtenida exitosamente', inscripcion[0]));

  } catch (error) {
    console.error('❌ Error al obtener inscripción:', error);
    res.status(500).json(errorResponse('Error interno del servidor'));
  }
});

// =====ACTUALIZAR INSCRIPCIÓN=====

router.put('/:torneoId/actualizarInscripcion', verificarToken, upload.single('lista_ejercito'), async (req, res) => {
  const { torneoId } = req.params;
  const jugadorId = req.usuario.userId;
  const { nombre_ejercito, banda, cantidad_minis, valor_banda } = req.body;

  // Validaciones ANTES de abrir conexión/transacción
  if (!nombre_ejercito || !nombre_ejercito.trim()) {
    return res.status(400).json(errorResponse('El nombre de la banda es obligatorio'));
  }

  if (!banda || !banda.trim()) {
    return res.status(400).json(errorResponse('La banda es obligatoria'));
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [inscripcion] = await connection.execute(
      'SELECT id FROM jugador_torneo_morheim WHERE torneo_id = ? AND jugador_id = ?',
      [torneoId, jugadorId]
    );

    if (inscripcion.length === 0) {
      await connection.rollback();
      return res.status(404).json(errorResponse('No estás inscrito en este torneo'));
    }

    const [torneos] = await connection.execute(
      `SELECT id, nombre_torneo, estado, puntos_ejercito
       FROM torneos_sistemas
       WHERE id = ? AND sistema = 'MORDHEIM'`,
      [torneoId]
    );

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

    // Validar valor de banda y minis contra el máximo del torneo
    const datosBanda = validarDatosBanda(valor_banda, cantidad_minis, Number(torneos[0].puntos_ejercito) || 0);
    if (datosBanda.error) {
      await connection.rollback();
      return res.status(400).json(errorResponse(datosBanda.error));
    }

    // Campos obligatorios
    const updateFields = ['nombre_ejercito = ?', 'banda = ?'];
    const updateValues = [nombre_ejercito.trim(), banda.trim()];

    // Opcionales: solo si vienen (nunca pasar undefined a mysql2)
    if (datosBanda.valorBanda !== null) {
      updateFields.push('valor_banda = ?');
      updateValues.push(datosBanda.valorBanda);
    }

    if (datosBanda.minis !== null) {
      updateFields.push('cantidad_minis = ?');
      updateValues.push(datosBanda.minis);
    }

    // PDF nuevo
    if (req.file) {
      updateFields.push('lista_ejercito = ?', 'lista_nombre = ?', 'lista_tamaño = ?');
      updateValues.push(req.file.buffer, req.file.originalname, req.file.size);
      console.log(`📄 Nueva lista recibida: ${req.file.originalname} (${req.file.size} bytes)`);
    }

    updateValues.push(torneoId, jugadorId);

    await connection.execute(
      `UPDATE jugador_torneo_morheim
       SET ${updateFields.join(', ')}
       WHERE torneo_id = ? AND jugador_id = ?`,
      updateValues
    );

    await connection.commit();

    const [inscripcionActualizada] = await connection.execute(
      `SELECT id, torneo_id, jugador_id, nombre_ejercito, banda,
              cantidad_minis, valor_banda, lista_nombre, lista_tamaño, created_at
       FROM jugador_torneo_morheim
       WHERE torneo_id = ? AND jugador_id = ?`,
      [torneoId, jugadorId]
    );

    res.json(
      successResponse('Inscripción actualizada correctamente', {
        inscripcion: inscripcionActualizada[0],
        lista_actualizada: !!req.file
      })
    );

  } catch (error) {
    await connection.rollback();
    console.error('❌ Error al actualizar inscripción:', error);
    res.status(500).json(errorResponse('Error al actualizar inscripción'));
  } finally {
    connection.release();
  }
});

// ==========================================
// GESTIÓN DE JUGADORES (organizadores y coorganizadores)
// ==========================================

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
      `SELECT id, estado, participantes_max, puntos_ejercito
       FROM torneos_sistemas
       WHERE id = ? AND sistema = 'MORDHEIM'`,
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
        'SELECT COUNT(*) AS total FROM jugador_torneo_morheim WHERE torneo_id = ?',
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
          'SELECT id FROM jugador_torneo_morheim WHERE torneo_id = ? AND jugador_id = ?',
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

    // Inscripción: valor de banda inicial = puntos de banda del torneo
    const [jugadorInsertado] = await connection.execute(
      `INSERT INTO jugador_torneo_morheim (
         torneo_id, jugador_id, nombre_ejercito, banda,
         lista_ejercito, lista_nombre, lista_tamaño,
         pagado, puntos_victoria, cantidad_minis, valor_banda, created_at
       ) VALUES (?, ?, ?, ?, NULL, NULL, NULL, 0, 0, 0, ?, NOW())`,
      [
        torneoId,
        usuarioId,
        (participante.nombre_banda || participante.nombre_ejercito || 'Por definir').trim(),
        (participante.banda || 'Por definir').trim(),
        Number(torneo.puntos_ejercito) || 0
      ]
    );

    await connection.commit();

    // Email de invitación (si falla, el jugador queda añadido igual)
    let emailEnviado = false;
    if (email) {
      try {
        const torneoInfo = await obtenerInfoTorneoParaEmail(torneoId);
        const resultado = await enviarInvitarJugador(
          {
            nombre,
            email,
            esNuevo: esNuevoUsuario,
            banda: participante.banda || null,
            nombre_banda: participante.nombre_banda || participante.nombre_ejercito || null
          },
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

router.post('/:torneoId/jugadores/reenviarInvitacionTodos', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId } = req.params;

    const torneoInfo = await obtenerInfoTorneoParaEmail(torneoId);
    if (!torneoInfo) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const [jugadores] = await pool.execute(
      `SELECT jtm.id, jtm.banda, jtm.nombre_ejercito, u.nombre, u.apellidos, u.email, u.estado_cuenta
       FROM jugador_torneo_morheim jtm
       INNER JOIN usuarios u ON jtm.jugador_id = u.id
       WHERE jtm.torneo_id = ?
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
          { nombre, email: j.email, esNuevo, banda: j.banda, nombre_banda: j.nombre_ejercito },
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
});

// ===== REENVIAR INVITACIÓN A UN JUGADOR (ORGANIZADORES) =====

router.post('/:torneoId/jugadores/:jugadorId/reenviarInvitacionInd', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId, jugadorId } = req.params; // jugadorId = jugador_torneo_morheim.id

    const [jugadorData] = await pool.execute(
      `SELECT jtm.id, jtm.banda, jtm.nombre_ejercito, u.nombre, u.apellidos, u.email, u.estado_cuenta
       FROM jugador_torneo_morheim jtm
       INNER JOIN usuarios u ON jtm.jugador_id = u.id
       WHERE jtm.id = ? AND jtm.torneo_id = ?`,
      [jugadorId, torneoId]
    );

    if (jugadorData.length === 0) {
      return res.status(404).json(errorResponse('Jugador no encontrado en este torneo'));
    }

    const jugador = jugadorData[0];

    if (!jugador.email) {
      return res.status(400).json(errorResponse('Este jugador no tiene email, no se le puede enviar la invitación'));
    }

    const torneoInfo = await obtenerInfoTorneoParaEmail(torneoId);
    if (!torneoInfo) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const nombreJugador = `${jugador.nombre || ''} ${jugador.apellidos || ''}`.trim();

    const resultado = await enviarInvitarJugador(
      {
        nombre: nombreJugador,
        email: jugador.email,
        esNuevo: jugador.estado_cuenta === 'pendiente_registro',
        banda: jugador.banda,
        nombre_banda: jugador.nombre_ejercito
      },
      torneoInfo
    );

    if (!resultado?.success) {
      return res.status(500).json(errorResponse('No se pudo reenviar la invitación'));
    }

    res.json(successResponse(`Invitación reenviada correctamente a ${nombreJugador}`, {
      jugador: nombreJugador,
      email: jugador.email
    }));

  } catch (error) {
    console.error('❌ Error al reenviar invitación individual:', error);
    res.status(500).json(errorResponse('Error al reenviar la invitación'));
  }
});

//======ACTUALIZAR EL PAGO INSCRIPCION (organizadores y coorganizadores)=====

router.patch('/:torneoId/jugadores/:jugadorId/pago', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  try {
    const { torneoId, jugadorId } = req.params; // jugadorId = jugador_torneo_morheim.id
    const { pagado } = req.body;

    if (!['pendiente', 'pagado'].includes(pagado)) {
      return res.status(400).json(errorResponse('Valor de pago inválido'));
    }

    const [result] = await pool.execute(
      `UPDATE jugador_torneo_morheim
       SET pagado = ?
       WHERE torneo_id = ? AND id = ?`,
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
      `SELECT id FROM torneos_sistemas WHERE id = ? AND sistema = 'MORDHEIM'`,
      [torneoId]
    );

    if (!torneo.length) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const [jugadores] = await pool.execute(
      `SELECT 
         COUNT(*) AS total,
         SUM(CASE WHEN pagado = 1 THEN 1 ELSE 0 END) AS pagados
       FROM jugador_torneo_morheim
       WHERE torneo_id = ?`,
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
      `SELECT nombre_torneo FROM torneos_sistemas WHERE id = ? AND sistema = 'MORDHEIM'`,
      [torneoId]
    );

    if (torneoExistente.length === 0) {
      await connection.rollback();
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const [[{ total }]] = await connection.execute(
      'SELECT COUNT(*) AS total FROM jugador_torneo_morheim WHERE torneo_id = ?',
      [torneoId]
    );

    if (total > 0) {
      await connection.rollback();
      return res.status(400).json(
        errorResponse('No se puede eliminar un torneo que ya tiene participantes inscritos')
      );
    }

    // Primero las filas que dependen del torneo
    await connection.execute('DELETE FROM organizadores_torneos WHERE torneo_id = ?', [torneoId]);
    await connection.execute('DELETE FROM torneos_sistemas WHERE id = ?', [torneoId]);

    await connection.commit();

    const nombre = torneoExistente[0].nombre_torneo;
    console.log(`✅ Torneo "${nombre}" eliminado correctamente`);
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
      `SELECT nombre_torneo, estado FROM torneos_sistemas WHERE id = ? AND sistema = 'MORDHEIM'`,
      [torneoId]
    );

    if (torneoExistente.length === 0) {
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const [participante] = await pool.execute(
      `SELECT jtm.id, jtm.jugador_id, u.nombre, u.apellidos
       FROM jugador_torneo_morheim jtm
       INNER JOIN usuarios u ON jtm.jugador_id = u.id
       WHERE jtm.torneo_id = ? AND jtm.jugador_id = ?`,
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

    const inscripcionId = participante[0].id; // las partidas guardan jugador_torneo_morheim.id
    const nombreJugador = `${participante[0].nombre} ${participante[0].apellidos || ''}`.trim();

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total
       FROM partidas_morheim
       WHERE torneo_id = ? AND (jugador1_id = ? OR jugador2_id = ?)`,
      [torneoId, inscripcionId, inscripcionId]
    );

    if (total > 0) {
      return res.status(400).json(
        errorResponse(`No se puede eliminar a ${nombreJugador} porque ya tiene ${total} partida(s) registrada(s) en este torneo`)
      );
    }

    await pool.execute('DELETE FROM jugador_torneo_morheim WHERE id = ?', [inscripcionId]);

    console.log(`✅ Jugador ${nombreJugador} eliminado del torneo ${torneoExistente[0].nombre_torneo}`);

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
// MÉTODOS PARA ACCEDER A JUGADORES DE LOS TORNEOS MORDHEIM
//====================================================

// =======OBTENER JUGADORES DE UN TORNEO=======

router.get('/:torneoId/jugadores', async (req, res) => {
    try {
        const { torneoId } = req.params;
        
        const [jugadores] = await pool.execute(`
            SELECT 
                jtm.id,
                jtm.jugador_id,
                u.nombre as jugador_nombre,
                u.apellidos as jugador_apellidos,
                u.nombre_alias,
                u.club,
                u.localidad,
                u.pais,
                jtm.banda,
                jtm.nombre_ejercito,
                jtm.cantidad_minis,
                jtm.valor_banda,
                (jtm.lista_ejercito IS NOT NULL) AS tiene_lista,
                jtm.lista_nombre,
                jtm.lista_tamaño,
                jtm.pagado,
                jtm.puntos_victoria,
                jtm.created_at as fecha_inscripcion
            FROM jugador_torneo_morheim jtm
            INNER JOIN usuarios u ON jtm.jugador_id = u.id
            WHERE jtm.torneo_id = ?
        `, [torneoId]);
        
        res.json(successResponse('Jugadores obtenidos', jugadores));
        
    } catch (error) {
        console.error('Error al obtener jugadores:', error);
        res.status(500).json(errorResponse('Error al obtener jugadores'));
    }
});

/// =====CAMBIAR ESTADO DEL TORNEO MORDHEIM=====

router.put('/:torneoId/estado', verificarToken, verificarOrganizadorTorneo, async (req, res) => {

  const { torneoId } = req.params;
  const { estado } = req.body;
  
  console.log(`\n🎯 ===== INICIANDO CAMBIO DE ESTADO MORDHEIM =====`);
  console.log(`📋 Torneo ID: ${torneoId}`);
  console.log(`📋 Estado solicitado: ${estado}`);
  
  try {
    // Validar que se envió el estado
    if (!estado) {
      return res.status(400).json(errorResponse('El estado es requerido'));
    }
    
    // Validar estados permitidos
    const estadosPermitidos = ['pendiente', 'en_curso', 'finalizado'];
    if (!estadosPermitidos.includes(estado)) {
      return res.status(400).json(
        errorResponse(`Estado no válido. Debe ser: ${estadosPermitidos.join(', ')}`)
      );
    }
    
    // Si el estado es "finalizado", usar transacción cross-database
    if (estado === 'finalizado') {
      console.log(`\n🏁 Estado es FINALIZADO - Iniciando transacción cross-database...`);
      
      const resultado = await executeCrossTransaction(async (connTorneos, connRanking) => {
        console.log(`✅ Conexiones obtenidas`);
        
        // Verificar que el torneo existe y es Mordheim
        const [torneo] = await connTorneos.query(
          'SELECT id, created_by, estado, nombre_torneo, sistema FROM torneos_sistemas WHERE id = ? AND sistema = ?',
          [torneoId, 'MORDHEIM']
        );
        
        console.log(`📊 Torneo encontrado:`, torneo[0]);
        
        if (torneo.length === 0) {
          const e = new Error('Torneo MORDHEIM no encontrado'); e.status = 404; throw e;
        }
        
        const estadoActual = torneo[0].estado;
        
        // Validaciones
        if (estadoActual === 'cancelado') {
          const e = new Error('No se puede cambiar el estado de un torneo cancelado'); e.status = 400; throw e;
        }
        
        if (estadoActual === 'finalizado') {
          const e = new Error('El torneo ya está finalizado'); e.status = 400; throw e;
        }
        
        // Actualizar el estado a finalizado
        console.log(`\n📝 Actualizando estado de torneo...`);
        await connTorneos.query(
          'UPDATE torneos_sistemas SET estado = ? WHERE id = ?',
          [estado, torneoId]
        );
        console.log(`✅ Estado actualizado a: ${estado}`);
        
        // Calcular ELO automáticamente
        console.log(`\n🎲 Llamando a actualizarEloAutomatico para MORDHEIM...`);
        let resultadoElo = null;
        let errorElo = null;
        
        try {
          // Si el ranking de Mordheim está en standby no se calcula el ELO
          if (!(await rankingActivo(connRanking, 'mordheim'))) {
            console.log('⏸️ Ranking de MORDHEIM en standby: no se calcula ELO');
            errorElo = 'Ranking en standby: no se ha calculado el ELO';
          } else {
            resultadoElo = await actualizarEloAutomatico(connTorneos, connRanking, torneoId);
            console.log(`✅ ELO calculado exitosamente:`, resultadoElo);
          }
        } catch (eloError) {
          console.error('❌ ERROR en actualizarEloAutomatico:', eloError);
          console.error('Stack:', eloError.stack);
          errorElo = eloError.message;
        }
        
        return {
          id: parseInt(torneoId),
          nombre_torneo: torneo[0].nombre_torneo,
          sistema: torneo[0].sistema,
          estado_anterior: estadoActual,
          estado_nuevo: estado,
          elo: resultadoElo,
          errorElo: errorElo
        };
      });
      
      console.log(`\n✅ Transacción completada`);
      console.log(`📊 Resultado final:`, resultado);
      
      // Construir respuesta
      let mensaje = `Torneo finalizado correctamente`;
      
      if (resultado.elo) {
        mensaje += ` - ELO calculado: ${resultado.elo.partidasProcesadas} partidas procesadas en ${resultado.elo.sistemaJuego}`;
      }
      
      if (resultado.errorElo) {
        mensaje += ` - Advertencia: ${resultado.errorElo}`;
      }
      
      return res.json(successResponse(mensaje, resultado));
      
    } else {
      // Para otros estados (pendiente, en_curso)
      console.log(`\n📝 Cambiando estado a: ${estado}`);
      
      const connection = await pool.getConnection();
      
      try {
        await connection.beginTransaction();
        
        const [torneo] = await connection.query(
          'SELECT id, created_by, estado, nombre_torneo FROM torneos_sistemas WHERE id = ? AND sistema = ?',
          [torneoId, 'MORDHEIM']
        );
        
        if (torneo.length === 0) {
          await connection.rollback();
          return res.status(404).json(errorResponse('Torneo no encontrado'));
        }
        
        const estadoActual = torneo[0].estado;
        
        console.log(`📊 Estado actual: ${estadoActual} → Nuevo: ${estado}`);
        
        if (estadoActual === 'cancelado') {
          await connection.rollback();
          return res.status(400).json(
            errorResponse('No se puede cambiar el estado de un torneo cancelado')
          );
        }

        if (estado === 'en_curso') {
          const [[{ total }]] = await connection.query(
            'SELECT COUNT(*) AS total FROM jugador_torneo_morheim WHERE torneo_id = ?',
            [torneoId]
          );

          if (total < 2) {
            await connection.rollback();
            return res.status(400).json(
              errorResponse('Se necesitan al menos 2 jugadores inscritos para iniciar el torneo')
            );
          }
        }
        
        // ⚠️ Permitir revertir de finalizado SOLO si no se ha procesado ELO
        if (estadoActual === 'finalizado') {
          const [eloCheck] = await connection.query(
            'SELECT elo_procesado FROM torneos_sistemas WHERE id = ?',
            [torneoId]
          );
          
          if (eloCheck[0]?.elo_procesado) {
            await connection.rollback();
            return res.status(400).json(
              errorResponse('No se puede revertir el estado de un torneo con ELO ya procesado. Contacta con el administrador.')
            );
          }
          
          console.log(`⚠️ Revirtiendo torneo finalizado (ELO no procesado)`);
        }
        
        await connection.query(
          'UPDATE torneos_sistemas SET estado = ? WHERE id = ?',
          [estado, torneoId]
        );
        
        await connection.commit();
        
        console.log(`✅ Estado del torneo ${torneoId} cambiado de "${estadoActual}" a "${estado}"`);
        
        res.json(
          successResponse(`Estado del torneo actualizado a "${estado}"`, {
            id: parseInt(torneoId),
            nombre_torneo: torneo[0].nombre_torneo,
            estado_anterior: estadoActual,
            estado_nuevo: estado
          })
        );
        
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
    
  } catch (error) {
    console.error('\n❌ ===== ERROR GENERAL MORDHEIM =====');
    console.error('Error:', error.message);
    res.status(error.status || 500).json(errorResponse(error.message || 'Error al cambiar el estado del torneo'));
  }
});

// ==========================================
// MÉTODOS DE PARTIDAS - MORDHEIM
// ==========================================
//
// Modelo de puntuación:
//  - Cada partida registra puntos de partida (escenario), valor de banda y nº de minis
//    de cada jugador DESPUÉS de la partida.
//  - Victoria = PV_VICTORIA, derrota = PV_DERROTA (ver constantes). NO HAY EMPATES:
//    con puntos iguales se rechaza el resultado (hay que corregirlo o marcar derrota de ambos).
//  - Derrota de ambos (derrota_ambos = true): los dos 0 PV y cuenta como perdida para los dos.
//  - BYE = victoria automática (3 PV), se confirma sola al generar la ronda.
//  - En cada partida, puntos_victoria_jX YA GUARDA el total: PV del resultado (3/0) + puntos de partida.
//    Ej: gana con 12 pts → puntos_victoria = 15. Pierde con 8 → 8. BYE → 3.
//  - Clasificación: 1º puntos de victoria acumulados, 2º valor de banda actual, 3º minis actuales.
//    "Actual" = el de su última partida confirmada; si aún no ha jugado, los puntos de banda del torneo.
//  - La clasificación se CALCULA siempre a partir de las partidas confirmadas,
//    así confirmar/desconfirmar nunca deja sumas descuadradas.
// ==========================================

const PV_VICTORIA = 4;
const PV_DERROTA = 1;

// ===== Helpers =====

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

const aEntero = (valor) => {
  const n = parseInt(valor, 10);
  return Number.isNaN(n) ? null : n;
};

/**
 * Calcula la clasificación del torneo a partir de las partidas confirmadas.
 * Devuelve TODOS los inscritos (también los que aún no han jugado), ordenados.
 */
const calcularClasificacion = async (conn, torneoId) => {
  const [inscritos] = await conn.execute(`
    SELECT
      jtm.id AS participacion_id,
      jtm.jugador_id,
      jtm.nombre_ejercito,
      jtm.banda,
      -- Valor de banda inicial (antes de la 1ª partida) = puntos de banda del torneo
      COALESCE(ts.puntos_ejercito, 0) AS valor_banda_inicial,
      COALESCE(jtm.cantidad_minis, 0) AS cantidad_minis_inicial,
      u.nombre AS jugador_nombre,
      u.apellidos AS jugador_apellidos,
      u.nombre_alias,
      u.club
    FROM jugador_torneo_morheim jtm
    INNER JOIN usuarios u ON jtm.jugador_id = u.id
    INNER JOIN torneos_sistemas ts ON ts.id = jtm.torneo_id
    WHERE jtm.torneo_id = ?
  `, [torneoId]);

  const [partidas] = await conn.execute(`
    SELECT
      jugador1_id, jugador2_id, ronda, es_bye, resultado_pm,
      puntos_victoria_j1, puntos_victoria_j2,
      puntos_partida_j1, puntos_partida_j2,
      valor_banda_j1, valor_banda_j2,
      cantidad_minis_j1, cantidad_minis_j2
    FROM partidas_morheim
    WHERE torneo_id = ? AND resultado_confirmado = TRUE
    ORDER BY ronda ASC, id ASC
  `, [torneoId]);

  // Estadísticas por participación (jugador_torneo_morheim.id)
  const stats = {};
  inscritos.forEach(j => {
    stats[j.participacion_id] = {
      id: j.participacion_id,
      participacion_id: j.participacion_id,
      jugador_id: j.jugador_id,
      jugador_nombre: j.jugador_nombre,
      jugador_apellidos: j.jugador_apellidos,
      nombre_alias: j.nombre_alias,
      club: j.club,
      nombre_ejercito: j.nombre_ejercito,
      banda: j.banda,
      partidas_jugadas: 0,
      partidas_ganadas: 0,
      partidas_perdidas: 0,
      byes: 0,
      puntos_victoria_totales: 0,
      puntos_partida_totales: 0,
      valor_banda: Number(j.valor_banda_inicial) || 0,
      cantidad_minis: Number(j.cantidad_minis_inicial) || 0
    };
  });

  const aplicar = (pid, { pv, pp, vb, minis, resultado }) => {
    const s = stats[pid];
    if (!s) return;
    s.partidas_jugadas += 1;
    s.puntos_victoria_totales += Number(pv) || 0;
    s.puntos_partida_totales += Number(pp) || 0;
    if (resultado === 'gana') s.partidas_ganadas += 1;
    if (resultado === 'pierde') s.partidas_perdidas += 1;
    // Las partidas vienen ordenadas por ronda → la última que tenga valor manda
    if (Number(vb) > 0) s.valor_banda = Number(vb);
    if (Number(minis) > 0) s.cantidad_minis = Number(minis);
  };

  partidas.forEach(p => {
    const esBye = Number(p.es_bye) === 1 || !p.jugador2_id;

    if (esBye) {
      aplicar(p.jugador1_id, { pv: p.puntos_victoria_j1, pp: 0, resultado: 'gana' });
      if (stats[p.jugador1_id]) stats[p.jugador1_id].byes += 1;
      return;
    }

    const RESULTADOS = {
      victoria_j1:   ['gana', 'pierde'],
      victoria_j2:   ['pierde', 'gana'],
      derrota_ambos: ['pierde', 'pierde']
    };
    const [r1, r2] = RESULTADOS[p.resultado_pm];
    if (!r1) return; // resultado pendiente o desconocido: no cuenta

    aplicar(p.jugador1_id, { pv: p.puntos_victoria_j1, pp: p.puntos_partida_j1, vb: p.valor_banda_j1, minis: p.cantidad_minis_j1, resultado: r1 });
    aplicar(p.jugador2_id, { pv: p.puntos_victoria_j2, pp: p.puntos_partida_j2, vb: p.valor_banda_j2, minis: p.cantidad_minis_j2, resultado: r2 });
  });

  // puntos_victoria_totales ya incluye los puntos de partida (se suman al guardar cada partida)
  Object.values(stats).forEach(s => {
    s.puntos_totales = s.puntos_victoria_totales;
  });

  const clasificacion = Object.values(stats).sort((a, b) =>
    (b.puntos_victoria_totales - a.puntos_victoria_totales) ||
    (b.valor_banda - a.valor_banda) ||
    (b.cantidad_minis - a.cantidad_minis)
  );

  clasificacion.forEach((j, i) => { j.posicion = i + 1; });

  return clasificacion;
};

/**
 * Guarda en jugador_torneo_morheim los PV acumulados (por si otras pantallas o el ELO los leen).
 */
const sincronizarPuntosInscripcion = async (conn, torneoId) => {
  const clasificacion = await calcularClasificacion(conn, torneoId);
  for (const j of clasificacion) {
    await conn.execute(
      'UPDATE jugador_torneo_morheim SET puntos_victoria = ? WHERE id = ? AND torneo_id = ?',
      [j.puntos_victoria_totales, j.participacion_id, torneoId]
    );
  }
};

// ======= OBTENER PARTIDAS DE UN TORNEO =========

router.get('/:torneoId/partidasTorneoMorheim', async (req, res) => {
  try {
    const { torneoId } = req.params;
    const { ronda } = req.query;

    let whereClause = 'WHERE pm.torneo_id = ?';
    const params = [torneoId];

    if (ronda) {
      whereClause += ' AND pm.ronda = ?';
      params.push(ronda);
    }

    const [partidas] = await pool.execute(`
      SELECT
        pm.id,
        pm.torneo_id,
        pm.ronda,
        pm.mesa,
        pm.nombre_partida,
        pm.es_bye,
        pm.resultado_pm,
        pm.resultado_confirmado,
        pm.puntos_victoria_j1,
        pm.puntos_victoria_j2,
        pm.puntos_partida_j1,
        pm.puntos_partida_j2,
        pm.valor_banda_j1,
        pm.valor_banda_j2,
        pm.cantidad_minis_j1,
        pm.cantidad_minis_j2,
        pm.created_at,
        pm.fecha_partida,
        pm.jugador1_id,
        pm.jugador2_id,

        jt1.jugador_id      AS jugador1_usuario_id,
        u1.nombre           AS jugador1_nombre,
        u1.apellidos        AS jugador1_apellidos,
        u1.nombre_alias     AS jugador1_alias,
        u1.club             AS jugador1_club,
        jt1.banda           AS jugador1_banda,
        jt1.nombre_ejercito AS jugador1_nombre_banda,

        jt2.jugador_id      AS jugador2_usuario_id,
        u2.nombre           AS jugador2_nombre,
        u2.apellidos        AS jugador2_apellidos,
        u2.nombre_alias     AS jugador2_alias,
        u2.club             AS jugador2_club,
        jt2.banda           AS jugador2_banda,
        jt2.nombre_ejercito AS jugador2_nombre_banda

      FROM partidas_morheim pm
      INNER JOIN jugador_torneo_morheim jt1 ON pm.jugador1_id = jt1.id
      INNER JOIN usuarios u1 ON jt1.jugador_id = u1.id
      LEFT JOIN jugador_torneo_morheim jt2 ON pm.jugador2_id = jt2.id AND pm.es_bye = FALSE
      LEFT JOIN usuarios u2 ON jt2.jugador_id = u2.id
      ${whereClause}
      ORDER BY pm.ronda, pm.mesa, pm.id
    `, params);

    const partidasFormateadas = partidas.map(p => ({
      ...p,
      jugador1: {
        banda: p.jugador1_banda || null,
        nombre_banda: p.jugador1_nombre_banda || null,
        club: p.jugador1_club || null
      },
      jugador2: p.jugador2_id ? {
        banda: p.jugador2_banda || null,
        nombre_banda: p.jugador2_nombre_banda || null,
        club: p.jugador2_club || null
      } : null
    }));

    res.json(partidasFormateadas);

  } catch (error) {
    console.error('❌ Error al obtener partidas Mordheim:', error);
    res.status(500).json(errorResponse('Error al obtener las partidas'));
  }
});

// ======OBTENER PARTIDA ESPECÍFICA=======

router.get('/:torneoId/partidasTorneoMorheim/:partidaId', verificarToken, async (req, res) => {
  try {
    const { torneoId, partidaId } = req.params;

    // jugador1_id / jugador2_id son jugador_torneo_morheim.id → se pasa por jtm para llegar a usuarios
    const [partidas] = await pool.execute(`
      SELECT
        pm.*,
        ts.nombre_torneo,
        jt1.jugador_id      AS jugador1_usuario_id,
        u1.nombre           AS jugador1_nombre,
        u1.apellidos        AS jugador1_apellidos,
        u1.nombre_alias     AS jugador1_alias,
        jt1.banda           AS jugador1_banda,
        jt1.nombre_ejercito AS jugador1_nombre_banda,
        jt2.jugador_id      AS jugador2_usuario_id,
        u2.nombre           AS jugador2_nombre,
        u2.apellidos        AS jugador2_apellidos,
        u2.nombre_alias     AS jugador2_alias,
        jt2.banda           AS jugador2_banda,
        jt2.nombre_ejercito AS jugador2_nombre_banda
      FROM partidas_morheim pm
      INNER JOIN torneos_sistemas ts ON pm.torneo_id = ts.id
      INNER JOIN jugador_torneo_morheim jt1 ON pm.jugador1_id = jt1.id
      INNER JOIN usuarios u1 ON jt1.jugador_id = u1.id
      LEFT JOIN jugador_torneo_morheim jt2 ON pm.jugador2_id = jt2.id
      LEFT JOIN usuarios u2 ON jt2.jugador_id = u2.id
      WHERE pm.id = ? AND pm.torneo_id = ?
    `, [partidaId, torneoId]);

    if (partidas.length === 0) {
      return res.status(404).json(errorResponse('Partida no encontrada'));
    }

    res.json(successResponse('Partida obtenida exitosamente', { partida: partidas[0] }));

  } catch (error) {
    console.error('❌ Error al obtener partida:', error);
    res.status(500).json(errorResponse('Error interno del servidor'));
  }
});

// ====== REGISTRAR RESULTADO DE PARTIDA ========

router.put('/:torneoId/partidasTorneoMorheim/:partidaId', verificarToken, async (req, res) => {
  try {
    const { partidaId, torneoId } = req.params;
    const userId = req.usuario.userId;

    // Se aceptan ambos nombres (puntos_partida_* y el antiguo puntos_partidas_*)
    const body = req.body;
    const puntosPartidaJ1 = aEntero(body.puntos_partida_j1 ?? body.puntos_partidas_j1);
    const puntosPartidaJ2 = aEntero(body.puntos_partida_j2 ?? body.puntos_partidas_j2);
    const valorBandaJ1 = aEntero(body.valor_banda_j1);
    const valorBandaJ2 = aEntero(body.valor_banda_j2);
    const minisJ1 = aEntero(body.cantidad_minis_j1);
    const minisJ2 = aEntero(body.cantidad_minis_j2);

    const faltan = [];
    if (puntosPartidaJ1 === null) faltan.push('puntos de partida J1');
    if (puntosPartidaJ2 === null) faltan.push('puntos de partida J2');
    if (valorBandaJ1 === null) faltan.push('valor de banda J1');
    if (valorBandaJ2 === null) faltan.push('valor de banda J2');
    if (minisJ1 === null) faltan.push('cantidad de minis J1');
    if (minisJ2 === null) faltan.push('cantidad de minis J2');

    if (faltan.length > 0) {
      return res.status(400).json(errorResponse(`Faltan datos: ${faltan.join(', ')}`));
    }

    if ([puntosPartidaJ1, puntosPartidaJ2, valorBandaJ1, valorBandaJ2, minisJ1, minisJ2].some(v => v < 0)) {
      return res.status(400).json(errorResponse('Ningún valor puede ser negativo'));
    }

    const [partida] = await pool.execute(`
      SELECT
        pm.id, pm.jugador1_id, pm.jugador2_id, pm.ronda,
        pm.resultado_confirmado, pm.es_bye,
        jt1.jugador_id AS jugador1_usuario_id,
        jt2.jugador_id AS jugador2_usuario_id,
        ts.estado
      FROM partidas_morheim pm
      INNER JOIN torneos_sistemas ts ON pm.torneo_id = ts.id
      LEFT JOIN jugador_torneo_morheim jt1 ON pm.jugador1_id = jt1.id
      LEFT JOIN jugador_torneo_morheim jt2 ON pm.jugador2_id = jt2.id
      WHERE pm.id = ? AND pm.torneo_id = ?
    `, [partidaId, torneoId]);

    if (partida.length === 0) {
      return res.status(404).json(errorResponse('Partida no encontrada'));
    }

    const p = partida[0];

    if (!p.jugador2_id || Number(p.es_bye) === 1) {
      return res.status(400).json(errorResponse('No se puede modificar una partida BYE. La victoria automática ya está registrada.'));
    }

    if (p.resultado_confirmado) {
      return res.status(400).json(errorResponse('Esta partida ya está confirmada. El organizador debe desconfirmarla primero.'));
    }

    if (p.estado !== 'en_curso') {
      return res.status(400).json(errorResponse('Solo se pueden registrar resultados con el torneo en curso'));
    }

    // Solo los dos jugadores de la mesa o un organizador
    const esJugadorDeLaMesa = [p.jugador1_usuario_id, p.jugador2_usuario_id].map(Number).includes(Number(userId));
    if (!esJugadorDeLaMesa && !(await esOrganizadorDelTorneo(pool, torneoId, userId))) {
      return res.status(403).json(errorResponse('Solo los jugadores de esta partida o un organizador pueden registrar el resultado'));
    }

    // El ganador lo elige quien mete el resultado: 'j1' | 'j2' | 'ambos'
    // (si no llega, se decide por puntos de partida como antes)
    const derrotaAmbos = body.derrota_ambos === true || body.derrota_ambos === 'true';
    const ganador = derrotaAmbos ? 'ambos' : body.ganador;

    if (ganador !== undefined && !['j1', 'j2', 'ambos'].includes(ganador)) {
      return res.status(400).json(errorResponse('Ganador no válido. Debe ser j1, j2 o ambos'));
    }

    let puntosVictoriaJ1, puntosVictoriaJ2, resultado;

    if (ganador === 'ambos') {
      puntosVictoriaJ1 = PV_DERROTA; puntosVictoriaJ2 = PV_DERROTA; resultado = 'derrota_ambos';
    } else if (ganador === 'j1') {
      puntosVictoriaJ1 = PV_VICTORIA; puntosVictoriaJ2 = PV_DERROTA; resultado = 'victoria_j1';
    } else if (ganador === 'j2') {
      puntosVictoriaJ1 = PV_DERROTA; puntosVictoriaJ2 = PV_VICTORIA; resultado = 'victoria_j2';
    } else if (puntosPartidaJ1 > puntosPartidaJ2) {
      puntosVictoriaJ1 = PV_VICTORIA; puntosVictoriaJ2 = PV_DERROTA; resultado = 'victoria_j1';
    } else if (puntosPartidaJ2 > puntosPartidaJ1) {
      puntosVictoriaJ1 = PV_DERROTA; puntosVictoriaJ2 = PV_VICTORIA; resultado = 'victoria_j2';
    } else {
      // En Mordheim no hay empates
      return res.status(400).json(errorResponse(
        'Indica quién ha ganado: no hay empates'
      ));
    }

    // Los puntos de victoria de la partida = PV del resultado + puntos de partida
    puntosVictoriaJ1 += puntosPartidaJ1;
    puntosVictoriaJ2 += puntosPartidaJ2;

    await pool.execute(`
      UPDATE partidas_morheim SET
        puntos_partida_j1 = ?,  puntos_partida_j2 = ?,
        valor_banda_j1 = ?,     valor_banda_j2 = ?,
        cantidad_minis_j1 = ?,  cantidad_minis_j2 = ?,
        puntos_victoria_j1 = ?, puntos_victoria_j2 = ?,
        resultado_pm = ?,
        resultado_confirmado = FALSE,
        fecha_partida = NOW()
      WHERE id = ?
    `, [
      puntosPartidaJ1, puntosPartidaJ2,
      valorBandaJ1, valorBandaJ2,
      minisJ1, minisJ2,
      puntosVictoriaJ1, puntosVictoriaJ2,
      resultado,
      partidaId
    ]);

    res.json(successResponse('Resultado registrado (pendiente de confirmación del organizador)', {
      partidaId: Number(partidaId),
      resultado,
      puntosVictoria: { jugador1: puntosVictoriaJ1, jugador2: puntosVictoriaJ2 },
      puntosPartida: { jugador1: puntosPartidaJ1, jugador2: puntosPartidaJ2 },
      valorBanda: { jugador1: valorBandaJ1, jugador2: valorBandaJ2 },
      cantidadMinis: { jugador1: minisJ1, jugador2: minisJ2 }
    }));

  } catch (error) {
    console.error('❌ Error al registrar partida:', error);
    res.status(500).json(errorResponse(manejarErrorDB(error)));
  }
});

// ====== CONFIRMAR / DESCONFIRMAR RESULTADO (ORGANIZADOR) ========

router.patch('/:torneoId/partidasTorneoMorheim/:partidaId/confirmar', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  const { torneoId, partidaId } = req.params;
  const confirmar = req.body.confirmar === true || req.body.confirmar === 'true';

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(`
      SELECT id, jugador2_id, es_bye, resultado_pm, resultado_confirmado
      FROM partidas_morheim
      WHERE id = ? AND torneo_id = ?
      FOR UPDATE
    `, [partidaId, torneoId]);

    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json(errorResponse('Partida no encontrada'));
    }

    const partida = rows[0];
    const esBye = !partida.jugador2_id || Number(partida.es_bye) === 1;

    if (confirmar && partida.resultado_confirmado) {
      await connection.rollback();
      return res.status(400).json(errorResponse('Esta partida ya está confirmada'));
    }

    if (!confirmar && !partida.resultado_confirmado) {
      await connection.rollback();
      return res.status(400).json(errorResponse('Esta partida no está confirmada'));
    }

    if (confirmar && !esBye && (!partida.resultado_pm || partida.resultado_pm === 'pendiente')) {
      await connection.rollback();
      return res.status(400).json(errorResponse('No se puede confirmar: la partida no tiene resultado registrado'));
    }

    await connection.execute(
      'UPDATE partidas_morheim SET resultado_confirmado = ? WHERE id = ?',
      [confirmar, partidaId]
    );

    // Recalcula los PV acumulados desde cero (sin sumas/restas que se descuadren)
    await sincronizarPuntosInscripcion(connection, torneoId);

    await connection.commit();

    res.json(successResponse(
      confirmar
        ? `✅ Resultado confirmado correctamente${esBye ? ' (BYE)' : ''}`
        : `⚠️ Resultado desconfirmado correctamente${esBye ? ' (BYE)' : ''}`,
      { partidaId: Number(partidaId), confirmado: confirmar, esBye }
    ));

  } catch (error) {
    await connection.rollback();
    console.error('❌ Error al confirmar resultado:', error);
    res.status(500).json(errorResponse('Error al confirmar resultado'));
  } finally {
    connection.release();
  }
});

// ======= OBTENER EMPAREJAMIENTOS DE RONDA (GET) =======

router.get('/:torneoId/obtenerEmparejamientosIndividuales', verificarToken, async (req, res) => {
  try {
    const { torneoId } = req.params;
    const { ronda } = req.query;

    let whereClause = 'WHERE pm.torneo_id = ?';
    const params = [torneoId];

    if (ronda) {
      whereClause += ' AND pm.ronda = ?';
      params.push(ronda);
    }

    const [partidas] = await pool.execute(`
      SELECT
        pm.*,
        jt1.jugador_id      AS jugador1_usuario_id,
        jt2.jugador_id      AS jugador2_usuario_id,
        u1.nombre           AS jugador1_nombre,
        u1.apellidos        AS jugador1_apellidos,
        u1.club             AS jugador1_club,
        jt1.banda           AS jugador1_banda,
        jt1.nombre_ejercito AS jugador1_nombre_banda,
        u2.nombre           AS jugador2_nombre,
        u2.apellidos        AS jugador2_apellidos,
        u2.club             AS jugador2_club,
        jt2.banda           AS jugador2_banda,
        jt2.nombre_ejercito AS jugador2_nombre_banda
      FROM partidas_morheim pm
      INNER JOIN jugador_torneo_morheim jt1 ON pm.jugador1_id = jt1.id
      INNER JOIN usuarios u1 ON jt1.jugador_id = u1.id
      LEFT JOIN jugador_torneo_morheim jt2 ON pm.jugador2_id = jt2.id AND pm.es_bye = FALSE
      LEFT JOIN usuarios u2 ON jt2.jugador_id = u2.id
      ${whereClause}
      ORDER BY pm.ronda, pm.mesa, pm.id
    `, params);

    res.json(partidas);

  } catch (error) {
    console.error('❌ Error al obtener emparejamientos:', error);
    res.status(500).json(errorResponse('Error al obtener los emparejamientos'));
  }
});

// ======= GUARDAR EMPAREJAMIENTOS DE RONDA (POST) =======

router.post('/:torneoId/guardarEmparejamientosIndividuales', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  const { torneoId } = req.params;
  const { emparejamientos } = req.body;
  const ronda = parseInt(req.body.ronda, 10);

  if (!Array.isArray(emparejamientos) || emparejamientos.length === 0) {
    return res.status(400).json(errorResponse('No hay emparejamientos que guardar'));
  }

  if (!ronda || ronda < 1) {
    return res.status(400).json(errorResponse('Ronda no válida'));
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // Torneo + escenarios por ronda
    const [torneos] = await connection.execute(`
      SELECT id, estado, rondas_max,
             partida_ronda_1, partida_ronda_2, partida_ronda_3, partida_ronda_4, partida_ronda_5
      FROM torneos_sistemas
      WHERE id = ? AND sistema = 'MORDHEIM'
    `, [torneoId]);

    if (torneos.length === 0) {
      await connection.rollback();
      return res.status(404).json(errorResponse('Torneo no encontrado'));
    }

    const torneo = torneos[0];

    if (torneo.estado !== 'en_curso') {
      await connection.rollback();
      return res.status(400).json(errorResponse('El torneo debe estar en curso para generar emparejamientos'));
    }

    if (ronda > torneo.rondas_max) {
      await connection.rollback();
      return res.status(400).json(errorResponse(`El torneo solo tiene ${torneo.rondas_max} rondas`));
    }

    // Para la ronda N, la ronda N-1 debe estar completa y confirmada
    if (ronda > 1) {
      const [[{ pendientes }]] = await connection.execute(
        'SELECT COUNT(*) AS pendientes FROM partidas_morheim WHERE torneo_id = ? AND ronda = ? AND resultado_confirmado = FALSE',
        [torneoId, ronda - 1]
      );
      if (pendientes > 0) {
        await connection.rollback();
        return res.status(400).json(errorResponse(`Quedan ${pendientes} partida(s) sin confirmar en la ronda ${ronda - 1}`));
      }
    }

    // No machacar una ronda que ya tiene resultados confirmados (salvo BYEs)
    const [[{ confirmadas }]] = await connection.execute(
      'SELECT COUNT(*) AS confirmadas FROM partidas_morheim WHERE torneo_id = ? AND ronda = ? AND resultado_confirmado = TRUE AND es_bye = FALSE',
      [torneoId, ronda]
    );
    if (confirmadas > 0) {
      await connection.rollback();
      return res.status(400).json(errorResponse(`La ronda ${ronda} ya tiene resultados confirmados. Desconfírmalos antes de regenerarla.`));
    }

    const escenario = torneo[`partida_ronda_${ronda}`] || `Ronda ${ronda}`;

    // Mapa usuarios.id → jugador_torneo_morheim.id
    const [inscritos] = await connection.execute(
      'SELECT id, jugador_id FROM jugador_torneo_morheim WHERE torneo_id = ?',
      [torneoId]
    );
    const participacionDe = {};
    inscritos.forEach(i => { participacionDe[i.jugador_id] = i.id; });

    // Validar que nadie aparece dos veces y que todos están inscritos
    const usados = new Set();
    for (const emp of emparejamientos) {
      for (const id of [emp.jugador1_id, emp.jugador2_id].filter(Boolean)) {
        if (!participacionDe[id]) {
          await connection.rollback();
          return res.status(400).json(errorResponse(`El jugador ${id} no está inscrito en el torneo`));
        }
        if (usados.has(id)) {
          await connection.rollback();
          return res.status(400).json(errorResponse(`El jugador ${id} aparece en más de una mesa`));
        }
        usados.add(id);
      }
    }

    await connection.execute(
      'DELETE FROM partidas_morheim WHERE torneo_id = ? AND ronda = ?',
      [torneoId, ronda]
    );

    let mesa = 1;
    for (const emp of emparejamientos) {
      const j1 = participacionDe[emp.jugador1_id];
      const j2 = emp.jugador2_id ? participacionDe[emp.jugador2_id] : null;
      const esBye = !j2;

      await connection.execute(`
        INSERT INTO partidas_morheim (
          torneo_id, jugador1_id, jugador2_id, ronda, mesa, nombre_partida,
          es_bye, resultado_pm,
          puntos_victoria_j1, puntos_victoria_j2,
          puntos_partida_j1, puntos_partida_j2,
          resultado_confirmado
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
      `, [
        torneoId,
        j1,
        j2,
        ronda,
        emp.mesa || mesa,
        emp.nombre_partida || escenario,
        esBye,
        esBye ? 'victoria_j1' : 'pendiente',
        esBye ? PV_VICTORIA : 0,
        0,
        esBye // el BYE queda confirmado directamente
      ]);

      mesa++;
    }

    await connection.execute(
      'UPDATE torneos_sistemas SET ronda_actual = ? WHERE id = ?',
      [ronda, torneoId]
    );

    // El BYE ya suma sus puntos
    await sincronizarPuntosInscripcion(connection, torneoId);

    await connection.commit();

    res.json(successResponse('Emparejamientos guardados correctamente', {
      ronda,
      escenario,
      total: emparejamientos.length
    }));

  } catch (error) {
    await connection.rollback();
    console.error('❌ Error al guardar emparejamientos:', error);
    res.status(500).json(errorResponse(error.message || 'Error al guardar emparejamientos'));
  } finally {
    connection.release();
  }
});

// ======ELIMINAR PARTIDA======

router.delete('/:torneoId/partidasTorneoMorheim/:partidaId', verificarToken, verificarOrganizadorTorneo, async (req, res) => {
  const { torneoId, partidaId } = req.params;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [result] = await connection.execute(
      'DELETE FROM partidas_morheim WHERE id = ? AND torneo_id = ?',
      [partidaId, torneoId]
    );

    if (result.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json(errorResponse('Partida no encontrada'));
    }

    // Si estaba confirmada, sus puntos desaparecen de la clasificación
    await sincronizarPuntosInscripcion(connection, torneoId);

    await connection.commit();
    res.json(successResponse('Partida eliminada exitosamente'));

  } catch (error) {
    await connection.rollback();
    console.error('❌ Error al eliminar partida:', error);
    res.status(500).json(errorResponse(manejarErrorDB(error)));
  } finally {
    connection.release();
  }
});

//=======OBTENER CLASIFICACIÓN=========

router.get('/:torneoId/obtenerClasificacionIndividual', async (req, res) => {
  try {
    const { torneoId } = req.params;
    const clasificacion = await calcularClasificacion(pool, torneoId);
    res.json(successResponse('Clasificación obtenida', clasificacion));
  } catch (error) {
    console.error('❌ Error al obtener la clasificación:', error);
    res.status(500).json(errorResponse('Error al obtener la clasificación'));
  }
});

// ======= ENDPOINTS PARA CORREOS - MORDHEIM =======

// ======= OBTENER JUGADORES PARA CORREOS (INDIVIDUAL) =======

router.get('/:torneoId/jugadores-correos', verificarToken, verificarOrganizadorTorneo, async (req, res) => {

    try {
        const { torneoId } = req.params;

        // Permisos: ya comprobados por verificarOrganizadorTorneo
        const [torneo] = await pool.execute(
            `SELECT id FROM torneos_sistemas WHERE id = ? AND sistema = 'MORDHEIM'`,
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
                jtm.banda,
                jtm.nombre_ejercito
            FROM jugador_torneo_morheim jtm
            INNER JOIN usuarios u ON jtm.jugador_id = u.id
            WHERE jtm.torneo_id=?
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
    try {
        const { torneoId } = req.params;
        const { destinatarios, asunto, mensaje, tipoTorneo } = req.body;

        // Permisos: ya comprobados por verificarOrganizadorTorneo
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

        if (!Array.isArray(destinatarios)) {
            return res.status(400).json(errorResponse('Destinatarios no válidos'));
        }

        // El remitente es el organizador que envía el correo (creador o coorganizador)
        const [remitente] = await pool.execute(
          'SELECT nombre, apellidos, email FROM usuarios WHERE id = ?',
          [req.usuario.userId]
        );

        if (remitente.length === 0) {
          return res.status(400).json(errorResponse('Organizador no encontrado'));
        }

        const datosOrganizador = {
            nombre: remitente[0].nombre,
            apellidos: remitente[0].apellidos,
            nombre_completo: `${remitente[0].nombre || ''} ${remitente[0].apellidos || ''}`.trim(),
            email: remitente[0].email
        };

        const nombreTorneo = torneo[0].nombre_torneo;
        const tipoJuego = 'MORDHEIM';
        let emails = [];

            // Para torneos individuales, obtener emails de jugadores
            const [jugadores] = await pool.query(`
                SELECT DISTINCT 
                    u.email, 
                    u.nombre,
                    u.apellidos,
                    CONCAT(u.nombre, ' ', u.apellidos) as nombre_completo
                FROM jugador_torneo_morheim jtm
                INNER JOIN usuarios u ON jtm.jugador_id = u.id
                WHERE jtm.torneo_id = ? 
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
                VALUES (?, 'MORDHEIM', ?, ?, ?, ?, ?, NOW())
            `, [
                torneoId,
                asunto,
                mensaje,
                enviosExitosos.length,
                enviosFallidos.length,
                tipoTorneo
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
      `UPDATE torneos_sistemas SET listas_ocultas_saga = ? WHERE id = ? AND sistema = 'MORDHEIM'`,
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
      SELECT jtm.lista_ejercito, jtm.lista_nombre, ts.estado, (COALESCE(ts.listas_ocultas_saga, 1) = 0) AS listas_visibles
      FROM jugador_torneo_morheim jtm
      INNER JOIN torneos_sistemas ts ON ts.id = jtm.torneo_id
      WHERE jtm.torneo_id = ? AND jtm.jugador_id = ? AND ts.sistema = 'MORDHEIM'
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
      return res.status(404).json(errorResponse('Este jugador no ha subido la lista de su banda'));
    }

    const nombre = (lista_nombre || 'lista_banda.pdf').replace(/"/g, '');
    const modo = req.query.ver ? 'inline' : 'attachment';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${modo}; filename="${encodeURIComponent(nombre)}"`);
    res.send(lista_ejercito);

  } catch (error) {
    console.error('❌ Error al descargar lista:', error);
    res.status(500).json(errorResponse('Error al descargar la lista'));
  }
});


export default router;