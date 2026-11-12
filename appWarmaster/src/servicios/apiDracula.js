import API_URL from "./apiUrl";

const API_BASE_URL = API_URL

class TorneosDraculaApi {
  constructor() {
    this.baseURL = `${API_BASE_URL}/torneosDracula`;
  }

   async request(endpoint, options = {}) {
    const url = `${this.baseURL}${endpoint}`;
    
    const token = localStorage.getItem('token');
    
    const isFormData = options.body instanceof FormData;
    
    const config = {
      headers: {
        ...(!isFormData && { 'Content-Type': 'application/json' }),
        ...(token && { 'Authorization': `Bearer ${token}` }),
        ...options.headers,
      },
      credentials: 'include',
      ...options,
    };

    if (config.body && typeof config.body === 'object' && !isFormData) {
      config.body = JSON.stringify(config.body);
    }

    try {
      const response = await fetch(url, config);
      
      if (!response.ok) {
        
        const errorData = await response.json().catch(() => ({}));

        if (response.status !== 404) {
          console.error("❌ Error del servidor:", errorData);
        }

        const err = new Error(errorData.mensaje || errorData.error || errorData.message || `HTTP error! status: ${response.status}`);
        err.status = response.status; // para distinguir un 404 sin depender del texto
        throw err;
      }
      
      return await response.json();
    } catch (error) {
      
      if (error.status !== 404) {
        console.error('API Error:', error);
      }
      throw error;
    }
  }

  // ====================
  // MÉTODOS DE TORNEOS 
  // ====================

  async obtenerTorneos() {
    return this.request('/obtenerTorneos');
  }

  async obtenerTorneo(torneoId) {
    return this.request(`/torneo/${torneoId}`);
  }

  async crearTorneo(torneoData) {
    return this.request('/creandoTorneo', {
      method: 'POST',
      body: torneoData,
    });
  }

  async actualizarTorneo(torneoId, torneoData) {
    return this.request(`/${torneoId}/actualizarTorneo`, {
      method: 'PUT',
      body: torneoData,
    });
  }

  // Obtener organizadores del torneo
  async obtenerOrganizadores(torneoId) {
    return this.request(`/${torneoId}/organizadores`);
  }

  // Agregar organizador
  async agregarOrganizador(torneoId, datos) {
    return this.request(`/${torneoId}/organizadores`, {
      method: 'POST',
      body: datos
    });
  }

  // Eliminar organizador
  async eliminarOrganizador(torneoId, organizadorId) {
    return this.request(
      `/${torneoId}/organizadores/${organizadorId}`,
      { method: 'DELETE' }
    );
  }

  async reenviarInvitacion(torneoId, organizadorId) {
    return this.request(`/${torneoId}/organizadores/${organizadorId}/reenviar`, {
      method: 'POST'
    });
  }

  async cambiarEstadoTorneo(torneoId, estado) {
    return this.request(`/${torneoId}/estado`, { 
      method: 'PUT',
      body: { estado },
    });
  }

  async eliminarTorneo(torneoId) {
    return this.request(`/${torneoId}/eliminarTorneo`, {
      method: 'DELETE',
    });
  }

  // ==================
  // INSCRIPCIONES
  // ==================

  async inscribirse(torneoId, inscripcionData) {
    return this.request(`/${torneoId}/inscripcion`, {
      method: 'POST',
      body: inscripcionData,
    });
  }

  async obtenerIncripcion(torneoId) {
    return this.request(`/${torneoId}/obtenerInscripcion`);
  }

  async actualizarInscripcion(torneoId, datosInscripcion) {
    return this.request(`/${torneoId}/actualizarInscripcion`, {
      method: 'PUT',
      body: datosInscripcion
    });
  }

  async añadirJugadorIndividual(torneoId, participante) {
    return this.request(`/${torneoId}/add-individual-participant`, {
      method: 'POST',
      body: { participante }
    });
  }

  // Reenviar invitación a todos los jugadores del torneo
  async reenviarInscripcionTodosJugadores(torneoId) {
    return this.request(`/${torneoId}/jugadores/reenviarInvitacionTodos`, {
      method: 'POST'
    });
  }

  // Reenviar invitación a un jugador (jugadorId = id de la inscripción)
  async reenviarInscripcionJugador(torneoId, jugadorId) {
    return this.request(`/${torneoId}/jugadores/${jugadorId}/reenviarInvitacionInd`, {
      method: 'POST'
    });
  }

  // Alias con el nombre que usan otras vistas
  async reenviarInscripcionIndivivual(torneoId, jugadorId) {
    return this.reenviarInscripcionJugador(torneoId, jugadorId);
  }

  async actualizarPagoJugador(torneoId, jugadorId, pagado) {
    return this.request(`/${torneoId}/jugadores/${jugadorId}/pago`, {
      method: 'PATCH',
      body: { pagado } // 'pagado' | 'pendiente'
    });
  }

  async verificarPagos(torneoId) {
    return this.request(`/${torneoId}/verificarPagos`, { 
      method: 'GET'
    });
  }

  // ====================================================
  // MÉTODOS PARA ACCEDER A JUGADORES DE LOS TORNEOS
  // ====================================================

  async eliminarJugadorTorneo(torneoId, jugadorId) {
    return this.request(`/${torneoId}/jugadores/${jugadorId}`, {
      method: 'DELETE',
    });
  }

  async obtenerJugadoresTorneo(torneoId) {
    return this.request(`/${torneoId}/jugadores`);
  }
 
  // ========================
  // MÉTODOS DE PARTIDAS
  // ========================

  async obtenerPartidasTorneo(torneoId, ronda) {
    const endpoint = ronda 
      ? `/${torneoId}/partidasTorneoDracula?ronda=${ronda}`
      : `/${torneoId}/partidasTorneoDracula`;
    
    const response = await this.request(endpoint);
    
    if (Array.isArray(response)) {
      return response;
    }
    
    return response.partidas || response.data?.partidas || [];
  }

  async obtenerPartida(torneoId, partidaId) {
    return this.request(`/${torneoId}/partidasTorneoDracula/${partidaId}`);
  }

  async registrarPartida(torneoId, partidaId, partida) {
    return this.request(`/${torneoId}/partidasTorneoDracula/${partidaId}`, {
      method: 'PUT',
      body: partida
    });
  }

  async confirmarResultado(torneoId, partidaId, confirmar) {
    return this.request(`/${torneoId}/partidasTorneoDracula/${partidaId}/confirmar`, {
      method: 'PATCH',
      body: { confirmar }
    });
  }

  async obtenerEmparejamientosIndividuales(torneoId, ronda = null) {
    const params = new URLSearchParams();
    if (ronda) params.append('ronda', ronda);
    
    const queryString = params.toString() ? `?${params.toString()}` : '';
    
    return this.request(`/${torneoId}/obtenerEmparejamientosIndividuales${queryString}`, {
      method: 'GET'
    });
  }

  async guardarEmparejamientosIndividuales(torneoId, emparejamientos, ronda) {
    return this.request(`/${torneoId}/guardarEmparejamientosIndividuales`, {
      method: 'POST',
      body: {
        emparejamientos: emparejamientos,
        ronda: ronda
      }
    });
  }

  async actualizarPartida(partidaId, torneoId, partida) {
    return this.request(`/${torneoId}/partidasTorneoDracula/${partidaId}`, {
      method: 'PUT',
      body: partida,
    });
  }

  async eliminarPartida(partidaId, torneoId) {
    return this.request(`/${torneoId}/partidasTorneoDracula/${partidaId}`, {
      method: 'DELETE',
    });
  }

    async obtenerJugadoresCorreos(torneoId) {
  return this.request(`/${torneoId}/jugadores-correos`, {
    method: 'GET'
  });
}

// Enviar correos a participantes
async enviarCorreoParticipantes(torneoId, datos) {
  return this.request(`/${torneoId}/enviar-correo`, {
    method: 'POST',
    body: datos
  });
}

  // ==================
  // CLASIFICACIÓN
  // ==================

  async obtenerClasificacionIndividual(torneoId) {
    return this.request(`/${torneoId}/obtenerClasificacionIndividual`, {
      method: 'GET'
    });
  }

  // ==================
  // ARCHIVOS PDF
  // ==================

  // Descargar bases del torneo
  async descargarBasesPDF(torneoId) {
    const token = localStorage.getItem('token');
    const url = `${this.baseURL}/${torneoId}/bases-pdf`; 
    
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          ...(token && { 'Authorization': `Bearer ${token}` }),
        },
      });

      if (!response.ok) {
        throw new Error('Error al descargar el PDF');
      }

      const blob = await response.blob();
      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = 'bases_torneo.pdf';
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename="(.+)"/);
        if (filenameMatch) {
          filename = filenameMatch[1];
        }
      }

      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(downloadUrl);

      return { success: true, filename };
    } catch (error) {
      console.error('Error al descargar PDF:', error);
      throw error;
    }
  }

  // ==================
  // LISTAS DE EJÉRCITO (públicas una vez empezado el torneo)
  // jugadorId = usuarios.id (jugador_id)
  // ==================

  urlListaPDF(torneoId, jugadorId, ver = false) {
    return `${this.baseURL}/${torneoId}/listasEjercitos-pdf/${jugadorId}${ver ? '?ver=1' : ''}`;
  }

  // Con token: antes de empezar el torneo el propio jugador y los organizadores
  // también pueden ver la lista
  cabecerasAuth() {
    const token = localStorage.getItem('token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  }

  // Ver en el navegador. La ventana se abre antes de cualquier await
  // para que el navegador no la bloquee como emergente.
  async verListaPDFJugador(torneoId, jugadorId) {
    const ventana = window.open('', '_blank');
    if (!ventana) {
      throw new Error('Por favor, permite ventanas emergentes para ver el PDF');
    }

    try {
      const response = await fetch(this.urlListaPDF(torneoId, jugadorId, true), {
        headers: this.cabecerasAuth()
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.mensaje || errorData.message || 'Error al visualizar la lista');
      }
      const blob = await response.blob();
      const pdfUrl = window.URL.createObjectURL(blob);
      ventana.location.href = pdfUrl;
      setTimeout(() => window.URL.revokeObjectURL(pdfUrl), 60000);
      return { success: true };
    } catch (error) {
      ventana.close();
      console.error('❌ Error al visualizar lista de ejército:', error);
      throw error;
    }
  }

  // Método antiguo: mismo comportamiento que verListaPDFJugador
  async verListaEjercito(torneoId, jugadorId) {
    return this.verListaPDFJugador(torneoId, jugadorId);
  }

  // Descargar
  async descargarListaEjercito(torneoId, jugadorId) {
    try {
      const response = await fetch(this.urlListaPDF(torneoId, jugadorId), {
        headers: this.cabecerasAuth()
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.mensaje || errorData.message || 'Error al descargar la lista de ejército');
      }

      const blob = await response.blob();

      let filename = `lista_ejercito_jugador_${jugadorId}.pdf`;
      const contentDisposition = response.headers.get('Content-Disposition');
      const match = contentDisposition?.match(/filename="?([^"]+)"?/);
      if (match?.[1]) filename = decodeURIComponent(match[1]);

      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(downloadUrl);

      return { success: true, filename };
    } catch (error) {
      console.error('❌ Error al descargar lista de ejército:', error);
      throw error;
    }
  }
}

export const torneosDraculaApi = new TorneosDraculaApi();
export default torneosDraculaApi;