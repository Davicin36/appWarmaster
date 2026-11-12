import { transporter } from "./emailHelpers.js";
import { obtenerConfigSistema, escaparHtml } from "./emailSistemas.js";

// =====================================================
// CORREOS DEL ORGANIZADOR A LOS PARTICIPANTES
// Válido para todos los sistemas: nombre y colores salen de emailSistemas.js
// tipoJuego puede llegar como 'SAGA', 'MORDHEIM', 'Flames of War'...
// =====================================================

const TEXTOS = {
    es: {
        saludo:         (nombre) => `Hola <strong>${nombre}</strong>,`,
        torneo_label:   '📜 Torneo:',
        equipo_label:   '🛡️ Equipo:',
        juego_label:    '🎮 Juego:',
        organizador_titulo: '📋 Datos del organizador:',
        org_nombre:     'Nombre:',
        org_email:      'Email:',
        pie_1:          'Este correo ha sido enviado desde la plataforma de gestión de torneos',
        pie_2:          'Si tienes alguna duda, contacta con el organizador del torneo',
        copyright:      (year) => `© ${year} Gestiona tus Torneos. Todos los derechos reservados.`,
        txt_saludo:     (nombre) => `Hola ${nombre},`,
        txt_organizador:'📋 Datos del organizador:',
        txt_nombre:     'Nombre:',
        txt_email:      'Email:',
        txt_telefono:   'Teléfono:',
    },
    en: {
        saludo:         (nombre) => `Hello <strong>${nombre}</strong>,`,
        torneo_label:   '📜 Tournament:',
        equipo_label:   '🛡️ Team:',
        juego_label:    '🎮 Game:',
        organizador_titulo: '📋 Organiser details:',
        org_nombre:     'Name:',
        org_email:      'Email:',
        pie_1:          'This email was sent from the tournament management platform',
        pie_2:          'If you have any questions, please contact the tournament organiser',
        copyright:      (year) => `© ${year} Gestiona tus Torneos. All rights reserved.`,
        txt_saludo:     (nombre) => `Hello ${nombre},`,
        txt_organizador:'📋 Organiser details:',
        txt_nombre:     'Name:',
        txt_email:      'Email:',
        txt_telefono:   'Phone:',
    }
};

const emailTorneo = {

    enviarCorreoParticipantes: async ({
        email,
        nombre,
        nombreTorneo,
        tipoJuego,
        asunto,
        mensaje,
        nombreEquipo = null,
        organizador  = null,
        lang         = 'es'
    }) => {

        try {
            const urlBase = process.env.FRONTEND_URL || 'https://www.gestionatustorneos.es';
            const tx = TEXTOS[lang] || TEXTOS.es;
            const year = new Date().getFullYear();

            const config = obtenerConfigSistema(tipoJuego);
            const juego = config.nombre;
            const { color, gradiente } = config;

            const nombreOrganizador = organizador
                ? (organizador.nombre_completo || `${organizador.nombre || ''} ${organizador.apellidos || ''}`.trim())
                : '';

            // El mensaje lo escribe el organizador: se escapa y se respetan los saltos de línea
            const mensajeHtml = escaparHtml(mensaje).replace(/\n/g, '<br>');

            const seccionOrganizador = organizador ? `
                <div class="organizador-info">
                    <p style="margin:0 0 10px 0;font-weight:bold;color:${color};">${tx.organizador_titulo}</p>
                    <p style="margin:5px 0;"><strong>${tx.org_nombre}</strong> ${escaparHtml(nombreOrganizador)}</p>
                    ${organizador.email ? `
                        <p style="margin:5px 0;"><strong>${tx.org_email}</strong>
                            <a href="mailto:${escaparHtml(organizador.email)}" style="color:${color};">${escaparHtml(organizador.email)}</a>
                        </p>` : ''}
                </div>` : '';

            const mailOptions = {
                // Sin caracteres raros en el remitente para no romper la cabecera
                from:    `"Gestiona Tus Torneos - ${juego.replace(/["<>]/g, '')}" <${process.env.EMAIL_FROM}>`,
                replyTo: organizador?.email || process.env.EMAIL_USER,
                to:      email,
                subject: asunto,
                html: `
                    <!DOCTYPE html>
                    <html lang="${lang}">
                    <head>
                        <meta charset="UTF-8">
                        <meta name="viewport" content="width=device-width, initial-scale=1.0">
                        <style>
                            body{font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;line-height:1.6;color:#333;margin:0;padding:0;background-color:#f4f4f4;}
                            .container{max-width:600px;margin:20px auto;background-color:white;border-radius:8px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,0.1);}
                            .header{background:${gradiente};color:white;padding:30px 20px;text-align:center;}
                            .logo{font-size:24px;font-weight:bold;margin-bottom:5px;}
                            .juego-badge{display:inline-block;background-color:rgba(255,255,255,0.2);padding:5px 15px;border-radius:20px;margin-top:10px;font-size:14px;}
                            .content{padding:30px;}
                            .greeting{font-size:18px;color:#2c3e50;margin-bottom:20px;}
                            .torneo-info{background-color:#f5f7ff;padding:20px;border-left:4px solid ${color};margin:25px 0;border-radius:4px;}
                            .torneo-info p{margin:8px 0;}
                            .torneo-info strong{color:${color};}
                            .mensaje{background-color:#f8f9fa;padding:20px;border-radius:4px;margin:20px 0;line-height:1.8;}
                            .organizador-info{background-color:#fff3cd;border-left:4px solid #ffc107;padding:15px;margin:20px 0;border-radius:4px;}
                            .footer{margin-top:30px;padding:20px;text-align:center;font-size:13px;color:#6c757d;background-color:#f8f9fa;border-top:1px solid #dee2e6;}
                            .footer p{margin:5px 0;}
                        </style>
                    </head>
                    <body>
                        <div class="container">
                            <div class="header">
                                <div class="logo">🏆 Gestiona Tus Torneos</div>
                                <div class="juego-badge">${escaparHtml(juego)}</div>
                            </div>
                            <div class="content">
                                <p class="greeting">${tx.saludo(escaparHtml(nombre))}</p>
                                <div class="torneo-info">
                                    <p><strong>${tx.torneo_label}</strong> ${escaparHtml(nombreTorneo)}</p>
                                    ${nombreEquipo ? `<p><strong>${tx.equipo_label}</strong> ${escaparHtml(nombreEquipo)}</p>` : ''}
                                    <p><strong>${tx.juego_label}</strong> ${escaparHtml(juego)}</p>
                                </div>
                                <div class="mensaje">${mensajeHtml}</div>
                                ${seccionOrganizador}
                            </div>
                            <div class="footer">
                                <p><strong>Gestiona Tus Torneos - ${escaparHtml(juego)}</strong></p>
                                <p>${tx.pie_1}</p>
                                <p>${tx.pie_2}</p>
                                <p style="margin-top:15px;color:#999;">
                                    <a href="${urlBase}" style="color:${color};text-decoration:none;">gestionatustorneos.es</a>
                                </p>
                                <p style="margin-top:5px;">${tx.copyright(year)}</p>
                            </div>
                        </div>
                    </body>
                    </html>
                `,
                text: `
${tx.txt_saludo(nombre)}

${'═'.repeat(39)}
${tx.torneo_label} ${nombreTorneo}
${nombreEquipo ? `${tx.equipo_label} ${nombreEquipo}\n` : ''}${tx.juego_label} ${juego}
${'═'.repeat(39)}

${mensaje}
${organizador ? `
${'─'.repeat(32)}
${tx.txt_organizador}
${tx.txt_nombre} ${nombreOrganizador}
${organizador.email    ? `${tx.txt_email} ${organizador.email}\n` : ''}${organizador.telefono ? `${tx.txt_telefono} ${organizador.telefono}` : ''}
` : ''}
${'═'.repeat(39)}

Gestiona Tus Torneos - ${juego}
${tx.pie_1}

Web: ${urlBase}

---
${tx.copyright(year)}
                `.trim()
            };

            const info = await transporter.sendMail(mailOptions);
            return { success: true, messageId: info.messageId || info.response?.messageId, email };

        } catch (error) {
            console.error('❌ [emailTorneo] Error al enviar email a:', email, error.message);
            return { success: false, error: error.message, email };
        }
    }
};

export { emailTorneo };