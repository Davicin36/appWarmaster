import API_URL from "./apiUrl";

const API_BASE_URL = API_URL

class TorneosWarmasterApi {
  constructor() {
    this.baseURL = `${API_BASE_URL}/torneosWarmaster`;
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

        // El backend devuelve el texto en "mensaje"
        const err = new Error(errorData.mensaje || errorData.error || errorData.message || `HTTP error! status: ${response.status}`);
        err.status = response.status;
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

  // Alias con el nombre antiguo
  async reenviarInscripcionIndivivual(torneoId, jugadorId) {
    return this.reenviarInscripcionJugador(torneoId, jugadorId);
  }

  async actualizarPagoJugador(torneoId, jugadorId, pagado) {
    return this.request(`/${torneoId}/jugadores/${jugadorId}/pago`, {
      method: 'PATCH',
      body: { pagado }
    })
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
      ? `/${torneoId}/partidasTorneoWarmaster?ronda=${ronda}`
      : `/${torneoId}/partidasTorneoWarmaster`;
    
    const response = await this.request(endpoint);
    
    if (Array.isArray(response)) {
      return response;
    }
    
    return response.partidas || response.data?.partidas || [];
  }

  async obtenerPartida(torneoId, partidaId) {
    return this.request(`/${torneoId}/partidasTorneoWarmaster/${partidaId}`);
  }

  async registrarPartida(torneoId, partidaId, partida) {
    return this.request(`/${torneoId}/partidasTorneoWarmaster/${partidaId}`, {
      method: 'PUT',
      body: partida
    });
  }

  async confirmarResultado(torneoId, partidaId, confirmar) {
    return this.request(`/${torneoId}/partidasTorneoWarmaster/${partidaId}/confirmar`, {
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
    return this.request(`/${torneoId}/partidasTorneoWarmaster/${partidaId}`, {
      method: 'PUT',
      body: partida,
    });
  }

  async eliminarPartida(partidaId, torneoId) {
    return this.request(`/${torneoId}/partidasTorneoWarmaster/${partidaId}`, {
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

    // ===== LISTAS DE EJÉRCITO (públicas una vez empezado el torneo) =====

  async obtenerListaPDF(torneoId, jugadorId, ver = false) {
    const token = localStorage.getItem('token');
    const url = `${this.baseURL}/${torneoId}/listasEjercitos-pdf/${jugadorId}${ver ? '?ver=1' : ''}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        ...(token && { 'Authorization': `Bearer ${token}` }),
      },
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(
        errorData.mensaje || errorData.error || errorData.message || `Error ${response.status} al obtener la lista`
      );
    }

    let filename = `lista_ejercito_${jugadorId}.pdf`;
    const contentDisposition = response.headers.get('Content-Disposition');
    const match = contentDisposition?.match(/filename="?([^"]+)"?/);
    if (match?.[1]) {
      try { filename = decodeURIComponent(match[1]); } catch { filename = match[1]; }
    }

    return { blob: await response.blob(), filename };
  }

  async verListaPDFJugador(torneoId, jugadorId) {
    // Se abre la pestaña ANTES del await para que el navegador no la bloquee
    const ventana = window.open('', '_blank');

    try {
      const { blob } = await this.obtenerListaPDF(torneoId, jugadorId, true);
      const pdfUrl = window.URL.createObjectURL(blob);

      if (ventana) {
        ventana.location.href = pdfUrl;
      } else if (!window.open(pdfUrl, '_blank')) {
        throw new Error('Permite las ventanas emergentes para ver el PDF');
      }

      setTimeout(() => window.URL.revokeObjectURL(pdfUrl), 60000);
      return { success: true };

    } catch (error) {
      if (ventana) ventana.close();
      console.error('❌ Error al ver la lista:', error);
      throw error;
    }
  }

  async descargarListaEjercito(torneoId, jugadorId) {
    try {
      const { blob, filename } = await this.obtenerListaPDF(torneoId, jugadorId);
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
      console.error('❌ Error al descargar la lista:', error);
      throw error;
    }
  }

  // Método antiguo: se mantiene por compatibilidad
  async verListaEjercito(torneoId, jugadorId) {
    return this.verListaPDFJugador(torneoId, jugadorId);
  }
}

export const torneosWarmasterApi = new TorneosWarmasterApi();
export default torneosWarmasterApi;