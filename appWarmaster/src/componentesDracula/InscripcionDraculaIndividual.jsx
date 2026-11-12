// componentesDracula/InscripcionDraculaIndividual.jsx

import React, { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";

import torneosDraculaApi from '@/servicios/apiDracula.js';
import { BANDAS_DRACULA } from '@/componentesDracula/funcionesDracula/constantesFuncionesDracula';
import Footer from '@/paginas/Footer.jsx'

import '@/estilos/inscripcion.css';

function InscripcionDraculaIndividual({ torneoId, torneo, user }) {
  const navigate = useNavigate();
  const location = useLocation();
  
  // Detectar si es modo edición
  const [ modoEdicion, setModoEdicion] = useState( 
    location.pathname.includes('editar-inscripcion') || 
    location.pathname.includes('actualizarInscripcion')
  );
  
  // Estados
  const [nombreBanda, setNombreBanda] = useState(""); // ✅ NUEVO ESTADO
  const [bandaSeleccionada, setBandaSeleccionada] = useState("");
  const [archivoPDF, setArchivoPDF] = useState(null);
  const [pdfActual, setPdfActual] = useState(null); 
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loadingPdf, setLoadingPdf] = useState(false);

  const userId = user?.id ?? user?.userId ?? null;

  // Solo se puede inscribir o modificar con el torneo pendiente
  const torneoCerrado = !!torneo?.estado && torneo.estado !== 'pendiente';

  // ==========================================
  // CARGAR INSCRIPCIÓN EXISTENTE (MODO EDICIÓN)
  // ==========================================

    useEffect(() => {
      const cargarInscripcion = async () => {
        try {
          setLoading(true);
          const dataInscripcion = await torneosDraculaApi.obtenerIncripcion(torneoId);
          
          if (dataInscripcion.success && dataInscripcion.data) {
            const inscripcion = dataInscripcion.data;
            
            // ✅ Si tiene inscripción, activar modo edición automáticamente
            setModoEdicion(true);
            setNombreBanda(inscripcion.nombre_banda || "");
            setBandaSeleccionada(inscripcion.banda || "");
            
            if (inscripcion.lista_nombre) {
              setPdfActual({
                nombre: inscripcion.lista_nombre,
                tamaño: inscripcion.lista_tamaño
              });
            }
          }
        } catch (err) {
          // 404 = no inscrito, es normal, no hacer nada
          if (err.status !== 404 && !err.message?.includes('404')) {
            console.error("❌ Error al cargar inscripción:", err);
            setError("No se pudo cargar tu inscripción");
          }
        } finally {
          setLoading(false);
        }
      };

      cargarInscripcion();
    }, [torneoId]); // ← ya no depende de modoEdicion

  // ==========================================
  // HANDLERS
  // ==========================================

  const handleArchivoPDF = (e) => {
    const file = e.target.files[0];
    
    if (!file) {
      setArchivoPDF(null);
      return;
    }
    
    // Validar que sea PDF
    if (file.type !== 'application/pdf') {
      setError('⚠️ Solo se permiten archivos PDF');
      e.target.value = '';
      setArchivoPDF(null);
      setTimeout(() => setError(''), 4000);
      return;
    }
    
    // Validar tamaño (máximo 16MB)
    const maxSize = 16 * 1024 * 1024;
    if (file.size > maxSize) {
      const tamañoMB = (file.size / 1024 / 1024).toFixed(2);
      setError(`⚠️ El archivo PDF (${tamañoMB}MB) supera el tamaño máximo de 16MB`);
      e.target.value = '';
      setArchivoPDF(null);
      setTimeout(() => setError(''), 5000);
      return;
    }
    
    setArchivoPDF(file);
    setError('');
  };

  const handleEliminarPDF = () => {
    setArchivoPDF(null);
    const fileInput = document.getElementById('listaPDF');
    if (fileInput) {
      fileInput.value = '';
    }
  };

  const handleVerPDF = async () => {
    if (!userId) {
      setError("No se pudo obtener tu ID de usuario");
      return;
    }

    try {
      setLoadingPdf(true);
      setError("");
      await torneosDraculaApi.verListaPDFJugador(torneoId, userId);
    } catch (err) {
      console.error("❌ Error al ver PDF:", err);
      setError(err.message || "Error al abrir el PDF");
      setTimeout(() => setError(""), 4000);
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleDescargarPDF = async () => {
    if (!userId) {
      setError("No se pudo obtener tu ID de usuario");
      return;
    }

    try {
      setLoadingPdf(true);
      setError("");
      await torneosDraculaApi.descargarListaEjercito(torneoId, userId);
    } catch (err) {
      console.error("❌ Error al descargar PDF:", err);
      setError(err.message || "Error al descargar el PDF");
      setTimeout(() => setError(""), 4000);
    } finally {
      setLoadingPdf(false);
    }
  };

  const eliminarInscripcion = async () => {
    if (!window.confirm('⚠️ ¿Estás seguro de que quieres eliminar tu inscripción?')) {
      return;
    }

    if (!userId) {
      setError("No se pudo obtener tu ID de usuario");
      return;
    }
    
    try {
      setLoading(true);
      // El backend espera el id de usuario
      const resultado = await torneosDraculaApi.eliminarJugadorTorneo(torneoId, userId);

      if (resultado?.success) {
        alert("✅ Inscripción eliminada correctamente");
        navigate('/');
      }
    } catch (error) {
      console.error("❌ Error al eliminar inscripción:", error);
      setError(error.message || "Error al eliminar la inscripción");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    
    // Validaciones
    if (!userId) {
      setError("No hay usuario autenticado");
      return;
    }

    if (torneoCerrado) {
      setError("El torneo ya ha empezado: no se pueden hacer cambios en la inscripción");
      return;
    }

    if (!nombreBanda.trim()) { // ✅ VALIDAR NOMBRE
      setError("Debes indicar el nombre de tu banda");
      return;
    }

    if (!bandaSeleccionada) {
      setError("Debes seleccionar una banda");
      return;
    }

    try {
      setLoading(true);
      
      let inscripcionData;
      
      if (archivoPDF) {
        inscripcionData = new FormData();
        inscripcionData.append('nombre_banda', nombreBanda.trim()); // ✅ AGREGAR NOMBRE
        inscripcionData.append('banda', bandaSeleccionada);
        inscripcionData.append('lista_ejercito', archivoPDF);
      } else {
        inscripcionData = {
          nombre_banda: nombreBanda.trim(), // ✅ AGREGAR NOMBRE
          banda: bandaSeleccionada
        };
      }

      let resultado;
      
      if (modoEdicion) {
        resultado = await torneosDraculaApi.actualizarInscripcion(torneoId, inscripcionData);
      } else {
        resultado = await torneosDraculaApi.inscribirse(torneoId, inscripcionData);
      }

      if (resultado?.success) {
        alert(modoEdicion ? "✅ ¡Inscripción actualizada con éxito!" : "✅ ¡Inscripción realizada con éxito!");
        navigate('/');
      } else {
        setError(resultado?.mensaje || resultado?.message || "Error al procesar la inscripción");
      }
      
    } catch (err) {
      console.error("❌ Error:", err);
      setError(err.message || "Error al procesar la inscripción");
    } finally {
      setLoading(false);
    }
  };

  const puntosMaximos = torneo?.puntos_banda || 100;

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="inscripcion-container">
      
      {/* TÍTULO */}
      <h1>
        {modoEdicion ? '✏️ Editar Inscripción' : '📝 Inscripción'}: {torneo?.nombre_torneo}
      </h1>
      
      {modoEdicion && !torneoCerrado && (
        <div className="info-message">
          ℹ️ Editando tu inscripción actual
        </div>
      )}

      {torneoCerrado && (
        <div className="info-message">
          🔒 El torneo ya ha empezado: tu inscripción no se puede modificar
        </div>
      )}
      
      {/* DATOS DEL PARTICIPANTE */}
      <section className="info-usuario">
        <h2>Datos del Participante</h2>
        <div className="datos-grid">
          <div className="dato-item">
            <label>Nombre:</label>
            <span>{user?.nombre} {user?.apellidos}</span>
          </div>
          
          <div className="dato-item">
            <label>Email:</label>
            <span>{user?.email}</span>
          </div>
          
          {user?.club && (
            <div className="dato-item">
              <label>Club:</label>
              <span>{user.club}</span>
            </div>
          )}

          {user?.localidad && (
            <div className="dato-item">
              <label>Localidad:</label>
              <span>{user.localidad}</span>
              <label>País:</label>
              <span>{user.pais}</span>
            </div>
          )}
        </div>
      </section>

      {/* DATOS DEL TORNEO */}
      <section className="info-torneo">
        <h2>Detalles del Torneo</h2>
        <div className="datos-grid">
          <div className="dato-item">
            <label>Puntos Máximos de la Banda:</label>
            <span>{puntosMaximos} puntos</span>
          </div>
          
          <div className="dato-item">
            <label>Fecha:</label>
            <span>
              {torneo?.fecha_inicio 
                ? new Date(torneo.fecha_inicio).toLocaleDateString('es-ES')
                : "N/A"}
            </span>
          </div>
        </div>
      </section>

      {/* FORMULARIO */}
      <form onSubmit={handleSubmit} className="inscripcion-form">
        
        {error && <div className="error-message">⚠️ {error}</div>}

        {/* SELECCIÓN DE EJÉRCITO */}
        <fieldset>
          <legend>⚔️ Datos de la Banda</legend>
          
          {/* ✅ NUEVO CAMPO: NOMBRE DE LA BANDA */}
          <div className="form-group">
            <label htmlFor="nombreEjercito">Nombre de la Banda:*</label>
            <input
              type="text"
              id="nombreEjercito"
              value={nombreBanda}
              onChange={(e) => setNombreBanda(e.target.value)}
              placeholder="Ej: Los Jinetes de Tombstone"
              maxLength={100}
              required
              disabled={loading}
            />
            <small className="help-text">
              💡 Dale un nombre personalizado a tu banda (máx. 100 caracteres)
            </small>
          </div>

          {/* SELECCIÓN DE FACCIÓN */}
          <div className="form-group">
            <label htmlFor="ejercito">Banda:*</label>
            <select
              id="ejercito"
              value={bandaSeleccionada}
              onChange={(e) => setBandaSeleccionada(e.target.value)}
              required
              disabled={loading}
            >
              <option value="">-- Selecciona una banda --</option>
              {BANDAS_DRACULA.map((banda, index) => (
                <option key={index} value={banda.nombre}>
                  {banda.nombre}
                </option>
              ))}
            </select>
          </div>
        </fieldset>

        {/* SUBIR LISTA DE LA BANDA (OPCIONAL) */}
        <fieldset>
          <legend>📄 Lista de la Banda (Opcional)</legend>
          
          {/* MOSTRAR PDF ACTUAL CON BOTONES */}
          {pdfActual && !archivoPDF && (
            <div className="pdf-actual">
              <div className="pdf-info">
                <p className="pdf-nombre">
                  📎 Lista actual: <strong>{pdfActual.nombre}</strong>
                </p>
                <p className="pdf-size">
                  Tamaño: {((pdfActual.tamaño || 0) / 1024).toFixed(2)} KB
                </p>
              </div>
              
              {/* BOTONES DE ACCIÓN PARA EL PDF */}
              <div className="pdf-actions">
                <button
                  type="button"
                  className="btn-view-pdf"
                  onClick={handleVerPDF}
                  disabled={loadingPdf || loading}
                  title="Abrir PDF en nueva pestaña"
                >
                  {loadingPdf ? '⏳' : '👁️'} Ver PDF
                </button>
                
                <button
                  type="button"
                  className="btn-download-pdf"
                  onClick={handleDescargarPDF}
                  disabled={loadingPdf || loading}
                  title="Descargar PDF"
                >
                  {loadingPdf ? '⏳' : '📥'} Descargar
                </button>
              </div>
              
              <small className="help-text">
                💡 Sube un nuevo archivo para reemplazar la lista actual
              </small>
            </div>
          )}

          {/* INPUT PARA SUBIR NUEVO PDF */}
          {!archivoPDF ? (
            <>
              <label htmlFor="listaPDF">
                {pdfActual ? 'Subir Nueva Lista:' : 'Subir Lista en PDF:'}
              </label>
              <input 
                id="listaPDF" 
                type="file"
                accept=".pdf"
                onChange={handleArchivoPDF}
                disabled={loading}
              />
              <small className="help-text-file">
                📎 Formato: PDF | Tamaño máximo: 16MB
              </small>
            </>
          ) : (
            <div className="archivo-seleccionado-container">
              <div className="archivo-info">
                <p className="archivo-nombre">
                  ✅ <strong>Nuevo archivo seleccionado:</strong> {archivoPDF.name}
                </p>
                <p className="archivo-tamaño">
                  📦 Tamaño: {(archivoPDF.size / 1024).toFixed(2)} KB
                </p>
              </div>
              <button
                type="button"
                onClick={handleEliminarPDF}
                className="btn-eliminar-pdf"
                disabled={loading}
              >
                🗑️ Quitar archivo
              </button>
            </div>
          )}
        </fieldset>
        
        {/* BOTONES */}
        <div className="button-group">
          <button 
            type="submit" 
            className="btn-primary" 
            disabled={loading || torneoCerrado || !bandaSeleccionada || !nombreBanda.trim()}
          >
            {loading 
              ? '⏳ Procesando...' 
              : (modoEdicion ? '✅ Guardar Cambios' : '✅ Inscribirme')}
          </button>

          {modoEdicion && !torneoCerrado && (
            <button 
              type="button" 
              className="btn-danger" 
              onClick={eliminarInscripcion}
              disabled={loading}
            >
              🗑️ Eliminar Inscripción
            </button>
          )}
              
          <button 
            type="button" 
            className="btn-secondary" 
            onClick={() => navigate(-1)} 
            disabled={loading}
          >
            ← Cancelar
          </button>
        </div>
      </form>
      <Footer />
    </div>
  );
}

export default InscripcionDraculaIndividual;