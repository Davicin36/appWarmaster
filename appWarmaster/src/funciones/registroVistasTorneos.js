// REGISTRO UNIFICADO DE VISTAS POR JUEGO

// SAGA - Importar todas las vistas

import VistaGeneralSaga from '../componentesSaga/administrarTorneo/VistaGeneralSaga';
import VistaJugadoresSaga from '../componentesSaga/administrarTorneo/VistaJugadoresSaga';
import VistaEmparejamientosSaga from '../componentesSaga/administrarTorneo/VistaEmparejamientosSaga';
import VistaClasificacionSaga from '../componentesSaga/administrarTorneo/VistaClasificacionSaga';

import VistaInformacionPublicaSaga from '../componentesSaga/verTorneo/VistaInformacionPublicaSaga';
import VistaEmparejamientosPublicaSaga from '../componentesSaga/verTorneo/VistaEmparejamientosPublicaSaga';
import VistaClasificacionPublicaSaga from '../componentesSaga/verTorneo/VistaClasificacionPublicaSaga';

// WARMASTER - Importar todas las vistas

import VistaGeneralWarmaster from '../componentesWarmaster/administrarTorneo/VistaGeneralWarmaster';
import VistaJugadoresWarmaster from '../componentesWarmaster/administrarTorneo/VistaJugadoresWarmaster';
import VistaEmparejamientosWarmaster from '../componentesWarmaster/administrarTorneo/VistaEmparejamientosWarmaster';
import VistaClasificacionWarmaster from '../componentesWarmaster/administrarTorneo/VistaClasificacionWarmaster';

import VistaInformacionPublicaWarmaster from '../componentesWarmaster/verTorneo/VistaInformacionPublicaWarmaster'
import VistaEmparejamientosPublicaWarmaster from '../componentesWarmaster/verTorneo/VistaEmparejamientosPublicaWarmaster';
import VistaClasificacionPublicaWarmaster from '../componentesWarmaster/verTorneo/VistaClasificacionPublicaWarmaster';

// FLAMES OF WAR - Importar todas las vistas

import VistaGeneralFow from '../componentesFow/administrarTorneo/VistaGeneralFow';
import VistaJugadoresFow from '../componentesFow/administrarTorneo/VistaJugadoresFow';
import VistaEmparejamientosFow from '../componentesFow/administrarTorneo/VistaEmparejamientosFow';
import VistaClasificacionFow from '../componentesFow/administrarTorneo/VistaClasificacionFow';

import VistaInformacionPublicaFow from '../componentesFow/verTorneo/VistaInformacionPublicaFow'
import VistaEmparejamientosPublicaFow from '../componentesFow/verTorneo/VistaEmparejamientosPublicaFow';
import VistaClasificacionPublicaFow from '../componentesFow/verTorneo/VistaClasificacionPublicaFow';

// EPIC ARMAGEDON - Importar todas las vistas

import VistaGeneralEpic from '../componentesEpic/administrarTorneo/VistaGeneralEpic';
import VistaJugadoresEpic from '../componentesEpic/administrarTorneo/VistaJugadoresEpic';
import VistaEmparejamientosEpic from '../componentesEpic/administrarTorneo/VistaEmparejamientosEpic';

import VistaInformacionPublicaEpic from '../componentesEpic/verTorneo/VistaInformacionPublicaEpic'
import VistaEmparejamientosPublicaEpic from '../componentesEpic/verTorneo/VistaEmparejamientosPublicaEpic';
import VistaClasificacionPublicaEpic from '../componentesEpic/verTorneo/VistaClasificacionPublicaEpic';

// DRACULA´S AMERICA - Importar todas las vistas

import VistaGeneralDracula from '../componentesDracula/administrarTorneo/VistaGeneralDracula';
import VistaJugadoresDracula from '../componentesDracula/administrarTorneo/VistaJugadoresDracula';
import VistaEmparejamientosDracula from '../componentesDracula/administrarTorneo/VistaEmparejamientosDracula';

import VistaInformacionPublicaDracula from '../componentesDracula/verTorneo/VistaInformacionPublicaDracula'
import VistaEmparejamientosPublicaDracula from '../componentesDracula/verTorneo/VistaEmparejamientosPublicaDracula';
import VistaClasificacionPublicaDracula from '../componentesDracula/verTorneo/VistaClasificacionPublicaDracula';

//  MORDHEIM - Importar todas las vistas

import VistaGeneralMorheim from '../componentesMorheim/administrarTorneo/VistaGeneralMorheim';
import VistaJugadoresMorheim from '../componentesMorheim/administrarTorneo/VistaJugadoresMorheim';
import VistaEmparejamientosMorheim from '../componentesMorheim/administrarTorneo/VistaEmparejamientosMorheim';
import VistaClasificacionMorheim from '../componentesMorheim/administrarTorneo/VistaClasificacionMorheim';

import VistaInformacionPublicaMorheim from '../componentesMorheim/verTorneo/VistaInformacionPublicaMorheim'
import VistaEmparejamientosPublicaMorheim from '../componentesMorheim/verTorneo/VistaEmparejamientosPublicaMorheim';
import VistaClasificacionPublicaMorheim from '../componentesMorheim/verTorneo/VistaClasificacionPublicaMorheim';

// BOLT ACTION- Importar todas las vistas
/*
import VistaGeneralBolt from '../componentesBolt/administrarTorneo/VistaGeneralBolt;
import VistaJugadoresBoltfrom '../componentesBolt/administrarTorneo/VistaJugadoresBolt';
import VistaEmparejamientosBolt from '../componentesBolt/administrarTorneo/VistaEmparejamientosBolt';
import VistaClasificacionBolt from '../componentesBolt/administrarTorneo/VistaClasificacionBolt';

import VistaInformacionPublicaBolt from '../componentesBolt/verTorneo/VistaInformacionPublicaBolt'
import VistaEmparejamientosPublicaBolt from '../componentesBolt/verTorneo/VistaEmparejamientosPublicaBolt';
import VistaClasificacionPublicabolt from '../componentesBolt/verTorneo/VistaClasificacionPublicaBolt';
*/
// REGISTRO PRINCIPAL

export const REGISTRO_VISTAS_TORNEOS = {
    "SAGA": {
        general: VistaGeneralSaga,
        jugadores: VistaJugadoresSaga,
        emparejamientos: VistaEmparejamientosSaga,
        clasificacion: VistaClasificacionSaga
    },
    "WARMASTER": {
        general: VistaGeneralWarmaster,
        jugadores: VistaJugadoresWarmaster,
        emparejamientos: VistaEmparejamientosWarmaster,
        clasificacion: VistaClasificacionWarmaster
    },
    
    "FOW": {
        general: VistaGeneralFow,
        jugadores: VistaJugadoresFow,
        emparejamientos: VistaEmparejamientosFow,
        clasificacion: VistaClasificacionFow
    },
    "EPIC": {
        general: VistaGeneralEpic,
        jugadores: VistaJugadoresEpic,
        emparejamientos: VistaEmparejamientosEpic,
        clasificacion: VistaClasificacionPublicaEpic
    },  
    "DRACULA": {
        general: VistaGeneralDracula,
        jugadores: VistaJugadoresDracula,
        emparejamientos: VistaEmparejamientosDracula,
        clasificacion: VistaClasificacionPublicaDracula
    },
    "MORDHEIM": {
        general: VistaGeneralMorheim,
        jugadores: VistaJugadoresMorheim,
        emparejamientos: VistaEmparejamientosMorheim,
        clasificacion: VistaClasificacionMorheim
    },
    /*
    "BOLT": {
        general: VistaGeneralBolt,
        jugadores: VistaJugadoresBolt,
        emparejamientos: VistaEmparejamientosBolt,
        clasificacion: VistaClasificacionBolt
    }
        */
    
};

// REGISTRO VISTAS PÚBLICAS (Ver Torneo)

export const REGISTRO_VISTAS_PUBLICAS = {
    "SAGA": {
        informacion: VistaInformacionPublicaSaga,
        emparejamientos: VistaEmparejamientosPublicaSaga,
        clasificacion: VistaClasificacionPublicaSaga
    },
    "WARMASTER": {
        informacion: VistaInformacionPublicaWarmaster,
        emparejamientos: VistaEmparejamientosPublicaWarmaster,
        clasificacion: VistaClasificacionPublicaWarmaster
    },
    "FOW": {
        informacion: VistaInformacionPublicaFow,
        emparejamientos: VistaEmparejamientosPublicaFow,
        clasificacion: VistaClasificacionPublicaFow
    },
    "EPIC": {
        informacion: VistaInformacionPublicaEpic,
        emparejamientos: VistaEmparejamientosPublicaEpic,
        clasificacion: VistaClasificacionPublicaEpic
    },
    "DRACULA": {
        informacion: VistaInformacionPublicaDracula,
        emparejamientos: VistaEmparejamientosPublicaDracula,
        clasificacion: VistaClasificacionPublicaDracula
    },
    "MORDHEIM": {
        informacion: VistaInformacionPublicaMorheim,
        emparejamientos: VistaEmparejamientosPublicaMorheim,
        clasificacion: VistaClasificacionPublicaMorheim
    },
    /*
    "BOLT": {
        informacion: VistaInformacionPublicaBolt,
        emparejamientos: VistaEmparejamientosPublicaBolt,
        clasificacion: VistaClasificacionPublicaBolt
    }
    */
};


export const obtenerVistaJuego = (tipoJuego, nombreVista) => {
    // Si tipoJuego es undefined, retornar null silenciosamente
    // (el portal ya manejará esto mostrando un loading)
    if (!tipoJuego) {
        return null;
    }
    
    const vistasJuego = REGISTRO_VISTAS_TORNEOS[tipoJuego];
    
    if (!vistasJuego) {
        console.warn(`⚠️ No se encontraron vistas para "${tipoJuego}".`);
        console.warn(`⚠️ Sistemas disponibles: ${Object.keys(REGISTRO_VISTAS_TORNEOS).join(', ')}`);
        return null;
    }
    
    const vista = vistasJuego[nombreVista];
    
    if (!vista) {
        console.warn(`⚠️ Vista "${nombreVista}" no encontrada para "${tipoJuego}"`);
        return null;
    }
    
    return vista;
};

export const obtenerVistaPublica = (tipoJuego, nombreVista) => {
    if (!tipoJuego) {
        return null;
    }
    
    const vistasJuego = REGISTRO_VISTAS_PUBLICAS[tipoJuego];
    
    if (!vistasJuego) {
        console.warn(`⚠️ No se encontraron vistas públicas para "${tipoJuego}".`);
        console.warn(`⚠️ Sistemas disponibles: ${Object.keys(REGISTRO_VISTAS_PUBLICAS).join(', ')}`);
        return null;
    }
    
    const vista = vistasJuego[nombreVista];
    
    if (!vista) {
        console.warn(`⚠️ Vista pública "${nombreVista}" no encontrada para "${tipoJuego}"`);
        return null;
    }
    
    return vista;
};