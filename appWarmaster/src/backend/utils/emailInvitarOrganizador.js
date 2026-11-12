import { transporter } from './emailHelpers.js';
import { obtenerConfigSistema, escaparHtml, formatearFechaEmail } from './emailSistemas.js';

// =====================================================
// EMAILS DE INVITACIÓN DE ORGANIZADORES
// Válidos para todos los sistemas: lo específico (nombre, colores,
// si admite equipos, puntos) está en emailSistemas.js
//
// Parámetro nuevo opcional en las dos funciones: sistema ('SAGA', 'MORDHEIM'...)
// Si no se pasa, el correo sale con estilo neutro, igual que antes.
// =====================================================

const TEXTOS = {
    es: {
        reg: {
            asunto:       (torneo, sistema) => `📋 Has sido añadido como organizador${sistema ? ` (${sistema})` : ''} - ${torneo}`,
            header:       '¡Has sido añadido como organizador! ⚔️',
            saludo:       (nombre) => `Hola <strong>${nombre}</strong>,`,
            intro:        (creador) => `<strong>${creador}</strong> te ha añadido como <strong>organizador</strong> del siguiente torneo:`,
            permisos_titulo: '🎯 Como organizador, ahora puedes:',
            btn:          '🎮 Ir a Mi Panel de Organizador',
            url_hint:     'Si el botón no funciona, copia y pega este enlace en tu navegador:',
            cuerpo:       'Accede a tu cuenta para comenzar a gestionar el torneo. Encontrarás todas las herramientas necesarias en tu panel de organizador.',
            contacto:     (creador) => `Si tienes alguna duda sobre cómo gestionar el torneo, no dudes en contactar con ${creador}.`,
            despedida:    '¡Mucha suerte con el torneo!',
            txt_header:   '¡Has sido añadido como organizador!',
            txt_intro:    (creador, torneo) => `${creador} te ha añadido como organizador del torneo:\n\n${torneo}`,
        },
        no_reg: {
            asunto:       (torneo, sistema) => `📋 Invitación como organizador${sistema ? ` (${sistema})` : ''} - ${torneo}`,
            header:       'Invitación como organizador de torneo ⚔️',
            saludo:       'Hola,',
            intro:        (creador) => `<strong>${creador}</strong> te ha invitado a ser <strong>organizador</strong> del siguiente torneo:`,
            aviso_titulo: '⚠️ Para aceptar esta invitación, necesitas completar tu registro',
            aviso_texto:  (email) => `Regístrate en nuestra aplicación usando este email (<strong>${email}</strong>) para convertirte en organizador del torneo.`,
            btn:          '✅ Completar Registro',
            url_hint:     'Si el botón no funciona, copia y pega este enlace en tu navegador:',
            permisos_titulo: '🎯 Como organizador, podrás:',
            txt_header:   'Invitación como organizador de torneo',
            txt_importante:'⚠️ IMPORTANTE: Para aceptar esta invitación, necesitas completar tu registro',
        },
        comun: {
            sistema_label:'🎲 Sistema:',
            fecha_label:  '📅 Fecha:',
            ubic_label:   '📍 Ubicación:',
            tipo_label:   '🎮 Tipo:',
            rondas_label: '🔁 Rondas:',
            por_confirmar:'Por confirmar',
            // {equipos} solo se muestra si el sistema admite equipos
            permisos: (admiteEquipos) => [
                admiteEquipos ? '✅ Gestionar participantes y equipos' : '✅ Gestionar participantes',
                '✅ Configurar emparejamientos',
                '✅ Registrar y confirmar resultados',
                '✅ Modificar la información del torneo',
                '✅ Gestionar inscripciones y pagos',
                '✅ Enviar correos a los participantes'
            ],
            equipo:       'Equipo de Gestiona tus Torneos',
        }
    },
    en: {
        reg: {
            asunto:       (torneo, sistema) => `📋 You have been added as organiser${sistema ? ` (${sistema})` : ''} - ${torneo}`,
            header:       'You have been added as organiser! ⚔️',
            saludo:       (nombre) => `Hello <strong>${nombre}</strong>,`,
            intro:        (creador) => `<strong>${creador}</strong> has added you as an <strong>organiser</strong> for the following tournament:`,
            permisos_titulo: '🎯 As organiser, you can now:',
            btn:          '🎮 Go to My Organiser Panel',
            url_hint:     'If the button does not work, copy and paste this link into your browser:',
            cuerpo:       'Log in to start managing the tournament. You will find all the tools you need in your organiser panel.',
            contacto:     (creador) => `If you have any questions about managing the tournament, please contact ${creador}.`,
            despedida:    'Good luck with the tournament!',
            txt_header:   'You have been added as organiser!',
            txt_intro:    (creador, torneo) => `${creador} has added you as organiser for the tournament:\n\n${torneo}`,
        },
        no_reg: {
            asunto:       (torneo, sistema) => `📋 Invitation as organiser${sistema ? ` (${sistema})` : ''} - ${torneo}`,
            header:       'Tournament organiser invitation ⚔️',
            saludo:       'Hello,',
            intro:        (creador) => `<strong>${creador}</strong> has invited you to be an <strong>organiser</strong> for the following tournament:`,
            aviso_titulo: '⚠️ To accept this invitation, you need to complete your registration',
            aviso_texto:  (email) => `Register on our platform using this email (<strong>${email}</strong>) to become a tournament organiser.`,
            btn:          '✅ Complete Registration',
            url_hint:     'If the button does not work, copy and paste this link into your browser:',
            permisos_titulo: '🎯 As organiser, you will be able to:',
            txt_header:   'Tournament organiser invitation',
            txt_importante:'⚠️ IMPORTANT: To accept this invitation, you need to complete your registration',
        },
        comun: {
            sistema_label:'🎲 System:',
            fecha_label:  '📅 Date:',
            ubic_label:   '📍 Location:',
            tipo_label:   '🎮 Type:',
            rondas_label: '🔁 Rounds:',
            por_confirmar:'To be confirmed',
            permisos: (admiteEquipos) => [
                admiteEquipos ? '✅ Manage participants and teams' : '✅ Manage participants',
                '✅ Configure pairings',
                '✅ Record and confirm results',
                '✅ Edit tournament information',
                '✅ Manage registrations and payments',
                '✅ Send emails to participants'
            ],
            equipo:       'The Gestiona tus Torneos team',
        }
    }
};

// ===== Piezas comunes a los dos correos =====

const prepararDatos = ({ sistema, nombreTorneo, fechaInicio, fechaFin, ubicacion, tipoTorneo, rondasMax, lang }) => {
    const c = (TEXTOS[lang] || TEXTOS.es).comun;
    const config = obtenerConfigSistema(sistema);

    const fIni = formatearFechaEmail(fechaInicio, lang);
    const fFin = formatearFechaEmail(fechaFin, lang);
    const fecha = fIni ? `${fIni}${fFin ? ` - ${fFin}` : ''}` : c.por_confirmar;

    // Lista de datos del torneo (solo los que existan)
    const filas = [
        sistema ? { label: c.sistema_label, valor: config.nombre } : null,
        { label: c.fecha_label, valor: fecha },
        { label: c.ubic_label, valor: ubicacion || c.por_confirmar },
        tipoTorneo ? { label: c.tipo_label, valor: tipoTorneo } : null,
        rondasMax ? { label: c.rondas_label, valor: rondasMax } : null
    ].filter(Boolean);

    return {
        c,
        config,
        nombreSistema: sistema ? config.nombre : '',
        filas,
        permisos: c.permisos(config.admiteEquipos),
        torneoHtml: escaparHtml(nombreTorneo)
    };
};

const htmlFilas = (filas) =>
    filas.map(f => `<li><strong>${f.label}</strong> ${escaparHtml(f.valor)}</li>`).join('');

const textoFilas = (filas) =>
    filas.map(f => `${f.label} ${f.valor}`).join('\n');

const estilosBase = (color, gradiente) => `
  body{font-family:Arial,sans-serif;line-height:1.6;color:#333;max-width:600px;margin:0 auto;padding:20px;background-color:#f4f4f4;}
  .container{background:white;border-radius:10px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,0.1);}
  .header{background:${gradiente};color:white;padding:30px;text-align:center;}
  .header h2{margin:0;font-size:24px;}
  .header .sistema{display:inline-block;margin-top:10px;padding:4px 14px;border-radius:20px;background:rgba(255,255,255,0.2);font-size:14px;}
  .content{padding:30px;}
  .content p{margin:15px 0;color:#555;}
  .torneo-info{background:#f8f9fa;padding:20px;border-radius:8px;margin:25px 0;border-left:4px solid ${color};}
  .torneo-info h3{margin-top:0;color:${color};font-size:20px;}
  .torneo-info ul{list-style:none;padding:0;margin:0;}
  .torneo-info li{padding:8px 0;border-bottom:1px solid #eee;color:#555;}
  .torneo-info li:last-child{border-bottom:none;}
  .torneo-info strong{color:#333;}
  .permisos-box{background:#f5f7ff;border:2px solid ${color};border-radius:8px;padding:20px;margin:25px 0;}
  .permisos-box h4{margin-top:0;color:${color};font-size:18px;}
  .permisos-box ul{margin:10px 0;padding-left:20px;}
  .permisos-box li{padding:5px 0;color:#333;}
  .warning-box{background:#fff3cd;border:2px solid #ffc107;border-radius:8px;padding:20px;margin:25px 0;}
  .warning-box strong{color:#856404;font-size:16px;}
  .warning-box p{margin:10px 0 0 0;color:#856404;}
  .button-container{text-align:center;margin:30px 0;}
  .url-box{background:#f8f9fa;border:2px solid ${color};padding:15px;border-radius:8px;margin:20px 0;word-break:break-all;text-align:center;}
  .url-box a{color:${color};font-weight:600;text-decoration:none;font-size:14px;}
  .footer{text-align:center;padding:25px 30px;background:#f8f9fa;color:#999;font-size:13px;border-top:1px solid #eee;}
  .footer p{margin:8px 0;}
`;

const boton = (url, texto, gradiente) => `
  <div class="button-container">
    <a href="${escaparHtml(url)}" target="_blank" rel="noopener noreferrer"
       style="display:inline-block;padding:15px 40px;background:${gradiente};color:#ffffff!important;text-decoration:none;border-radius:8px;font-weight:bold;font-size:16px;box-shadow:0 4px 15px rgba(0,0,0,0.2);">
      ${texto}
    </a>
  </div>`;

const pieHtml = (urlBase, equipo, color) => `
  <div class="footer">
    <p><strong>${equipo}</strong></p>
    <p style="margin-top:10px;"><a href="${urlBase}" target="_blank" rel="noopener noreferrer" style="color:${color};text-decoration:none;">www.gestionatustorneos.es</a></p>
  </div>`;

// =====================================================
// ORGANIZADOR YA REGISTRADO
// =====================================================

export async function enviarInvitacionOrganizadorRegistrado({
    destinatario, nombreDestinatario, creadorNombre, nombreTorneo,
    fechaInicio, fechaFin, ubicacion, tipoTorneo, rondasMax,
    sistema = null,
    lang = 'es'
}) {
    try {
        const urlBase = process.env.FRONTEND_URL || 'https://www.gestionatustorneos.es';
        const urlPanel = `${urlBase}/perfil`;
        const tx = (TEXTOS[lang] || TEXTOS.es).reg;
        const { c, config, nombreSistema, filas, permisos, torneoHtml } =
            prepararDatos({ sistema, nombreTorneo, fechaInicio, fechaFin, ubicacion, tipoTorneo, rondasMax, lang });

        const creadorHtml = escaparHtml(creadorNombre);

        const mailOptions = {
            from:    `"Gestiona Tus Torneos" <${process.env.EMAIL_FROM}>`,
            to:      destinatario,
            subject: tx.asunto(nombreTorneo, nombreSistema),
            html: `
            <!DOCTYPE html><html lang="${lang}"><head><meta charset="UTF-8"><style>${estilosBase(config.color, config.gradiente)}</style></head><body>
            <div class="container">
              <div class="header">
                <h2>${tx.header}</h2>
                ${nombreSistema ? `<div class="sistema">${escaparHtml(nombreSistema)}</div>` : ''}
              </div>
              <div class="content">
                <p>${tx.saludo(escaparHtml(nombreDestinatario || destinatario))}</p>
                <p>${tx.intro(creadorHtml)}</p>
                <div class="torneo-info">
                  <h3>📋 ${torneoHtml}</h3>
                  <ul>${htmlFilas(filas)}</ul>
                </div>
                <div class="permisos-box">
                  <h4>${tx.permisos_titulo}</h4>
                  <ul>${permisos.map(p => `<li>${p}</li>`).join('')}</ul>
                </div>
                ${boton(urlPanel, tx.btn, config.gradiente)}
                <div class="url-box">
                  <p style="margin-bottom:10px;color:#666;font-size:14px;">${tx.url_hint}</p>
                  <a href="${urlPanel}" target="_blank" rel="noopener noreferrer">${urlPanel}</a>
                </div>
                <p style="margin-top:20px;">${tx.cuerpo}</p>
                <p>${tx.contacto(creadorHtml)}</p>
                <p><strong>${tx.despedida}</strong></p>
              </div>
              ${pieHtml(urlBase, c.equipo, config.color)}
            </div></body></html>`,
            text: `
${tx.txt_header}

${tx.txt_intro(creadorNombre, nombreTorneo)}

${textoFilas(filas)}

${tx.permisos_titulo}
${permisos.join('\n')}

${urlPanel}

${c.equipo}
Web: ${urlBase}
            `.trim()
        };

        const result = await transporter.sendMail(mailOptions);
        console.log(`✅ Email enviado a organizador registrado: ${destinatario}`);
        return { success: true, messageId: result.messageId || result.response?.messageId, destinatario };

    } catch (error) {
        console.error(`❌ Error enviando email a ${destinatario}:`, error.message);
        throw error;
    }
}

// =====================================================
// ORGANIZADOR SIN CUENTA (debe registrarse)
// =====================================================

export async function enviarInvitacionOrganizadorNoRegistrado({
    destinatario, nombreTorneo, creadorNombre,
    fechaInicio, fechaFin, ubicacion, tipoTorneo, rondasMax,
    sistema = null,
    lang = 'es'
}) {
    try {
        const urlBase = process.env.FRONTEND_URL || 'https://www.gestionatustorneos.es';
        const urlRegistro = `${urlBase}/registrarse?email=${encodeURIComponent(destinatario)}`;
        const tx = (TEXTOS[lang] || TEXTOS.es).no_reg;
        const { c, config, nombreSistema, filas, permisos, torneoHtml } =
            prepararDatos({ sistema, nombreTorneo, fechaInicio, fechaFin, ubicacion, tipoTorneo, rondasMax, lang });

        const mailOptions = {
            from:    `"Gestiona Tus Torneos" <${process.env.EMAIL_FROM}>`,
            to:      destinatario,
            subject: tx.asunto(nombreTorneo, nombreSistema),
            html: `
            <!DOCTYPE html><html lang="${lang}"><head><meta charset="UTF-8"><style>${estilosBase(config.color, config.gradiente)}</style></head><body>
            <div class="container">
              <div class="header">
                <h2>${tx.header}</h2>
                ${nombreSistema ? `<div class="sistema">${escaparHtml(nombreSistema)}</div>` : ''}
              </div>
              <div class="content">
                <p>${tx.saludo}</p>
                <p>${tx.intro(escaparHtml(creadorNombre))}</p>
                <div class="torneo-info">
                  <h3>📋 ${torneoHtml}</h3>
                  <ul>${htmlFilas(filas)}</ul>
                </div>
                <div class="warning-box">
                  <strong>${tx.aviso_titulo}</strong>
                  <p>${tx.aviso_texto(escaparHtml(destinatario))}</p>
                </div>
                ${boton(urlRegistro, tx.btn, 'linear-gradient(135deg,#4caf50,#388e3c)')}
                <div class="url-box">
                  <p style="margin-bottom:10px;color:#666;font-size:14px;">${tx.url_hint}</p>
                  <a href="${escaparHtml(urlRegistro)}" target="_blank" rel="noopener noreferrer">${escaparHtml(urlRegistro)}</a>
                </div>
                <div class="permisos-box">
                  <h4>${tx.permisos_titulo}</h4>
                  <ul>${permisos.map(p => `<li>${p}</li>`).join('')}</ul>
                </div>
              </div>
              ${pieHtml(urlBase, c.equipo, config.color)}
            </div></body></html>`,
            text: `
${tx.txt_header}

${tx.intro(creadorNombre).replace(/<[^>]+>/g, '')}

${nombreTorneo}
${textoFilas(filas)}

${tx.txt_importante}
${urlRegistro}

${tx.permisos_titulo}
${permisos.join('\n')}

${c.equipo}
Web: ${urlBase}
            `.trim()
        };

        const result = await transporter.sendMail(mailOptions);
        console.log(`✅ Email de invitación enviado a: ${destinatario}`);
        return { success: true, messageId: result.messageId || result.response?.messageId, destinatario };

    } catch (error) {
        console.error(`❌ Error enviando email a ${destinatario}:`, error.message);
        throw error;
    }
}