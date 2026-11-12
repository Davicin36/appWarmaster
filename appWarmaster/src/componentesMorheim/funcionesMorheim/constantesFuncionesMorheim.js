/**
 * CONSTANTES MORDHEIM
 */
export const PARTICIPANTES_RANGO = {
    min: 4,
    max: 100,
    default: 16
};

export const PUNTOS_BANDA_MORDHEIM = {
  min: 250,
  max: 1000,
  default: 500
};

export const ESTADOS_TORNEO_MORDHEIM = [
    { valor: 'pendiente', nombre: 'Pendiente', emoji: '⏳' },
    { valor: 'en_curso', nombre: 'En Curso', emoji: '▶️' },
    { valor: 'finalizado', nombre: 'Finalizado', emoji: '🏁' }
];

export const RONDAS_DISPONIBLES = [
    { valor: 3, nombre: '3 Rondas' },
    { valor: 4, nombre: '4 Rondas' },
    { valor: 5, nombre: '5 Rondas' }    
];

export const BANDAS_MORDHEIM = [
    {nombre: 'MERCENARIOS DE REIKLAND'},
    {nombre: 'MERCENARIOS DE MIDDENHEIM'},
    {nombre: 'MERCENARIOS DE MARIENBURGO'},
    {nombre: 'EL CULTO DE LOS POSEIDOS'},
    {nombre: 'CAZADORES DE BRUJAS'},
    {nombre: 'LAS HERMANAS DE SIGMAR'},
    {nombre: 'LOS NO MUERTOS'},
    {nombre: 'SKAVENS'},
    {nombre: 'MERCENARIOS DE AVERLAND'},
    {nombre: ' MERCENARIOS DE KISLEV'},
    {nombre: 'INCURSORES HOMBRES BESTIA'},
    {nombre: 'FERIA AMBULANTE DEL CAOS'},
    {nombre: 'ORCOS Y GOBLINS'},
    {nombre: 'MERCENARIOS DE OSTLAND'},
    {nombre: 'BUSCADORES DE TESOROS ENANOS'},
]

export const TIPOS_PARTIDA_MORDHEIM = [
    "A la búsqueda de piedra Bruja",
    "Pelea callejera",
    "Tesoro Escondido",
    "Ocupar",
    "Escaramuza",
    "¡No pasaréis!",
    "Ataque sorpresa",
    "Encuentro casual",
    "Defender el botín"
];

export const validarPuntosEjercito = (puntos) => {
    return puntos >= PUNTOS_BANDA_MORDHEIM.min && puntos <= PUNTOS_BANDA_MORDHEIM.max;
};