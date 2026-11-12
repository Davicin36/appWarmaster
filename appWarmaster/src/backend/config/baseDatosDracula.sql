CREATE DATABASE torneos;

USE torneos;


/**
====================
   TABLAS EPIC
   ===================
   */

CREATE TABLE jugador_torneo_dracula (
  id INT PRIMARY KEY AUTO_INCREMENT,
  torneo_id INT NOT NULL,
  jugador_id INT NOT NULL,
  banda VARCHAR(100) NULL DEFAULT NULL,
  nombre_banda VARCHAR(200) NULL DEFAULT NULL,
  lista_ejercito LONGBLOB,
  lista_nombre VARCHAR(255), 
  lista_tamaño INT,      
  pagado INT DEFAULT 0,
  puntos_ronda INT DEFAULT 0,
  puntos_victoria INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (torneo_id) REFERENCES torneos_sistemas(id) ON DELETE CASCADE,
  FOREIGN KEY (jugador_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  UNIQUE KEY unique_participante (torneo_id, jugador_id)
);

CREATE TABLE clasificacion_jugadores_dracula (
  id INT PRIMARY KEY AUTO_INCREMENT,
  torneo_id INT NOT NULL,
  jugador_id INT NOT NULL,
  partidas_jugadas INT DEFAULT 0, 
  partidas_ganadas INT DEFAULT 0,
  partidas_empatadas INT DEFAULT 0,
  partidas_perdidas INT DEFAULT 0,
  puntos_victoria_totales INT DEFAULT 0,
  puntos_ronda_totales INT DEFAULT 0,
  FOREIGN KEY (torneo_id) REFERENCES torneos_sistemas(id) ON DELETE CASCADE,
  FOREIGN KEY (jugador_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  UNIQUE KEY unique_torneo_jugador (torneo_id, jugador_id)
);


CREATE TABLE partidas_dracula (
    id INT PRIMARY KEY AUTO_INCREMENT,
    torneo_id INT NOT NULL,
    nombre_partida VARCHAR(100) NOT NULL,
    jugador1_id INT NOT NULL,
    jugador2_id INT NULL,
    jugador3_id INT NULL,
    jugador4_id INT NULL,
    es_bye BOOLEAN DEFAULT FALSE,
    puntos_victoria_j1 INT DEFAULT 0,
    puntos_victoria_j2 INT DEFAULT 0,
    puntos_victoria_j3 INT NOT NULL DEFAULT 0,
    puntos_victoria_j4 INT NOT NULL DEFAULT 0,
    objetivos_cumplidos_j1 INT NOT NULL DEFAULT 0,
    objetivos_cumplidos_j2 INT NOT NULL DEFAULT 0,
    objetivos_cumplidos_j3 INT NOT NULL DEFAULT 0,
    objetivos_cumplidos_j4 INT NOT NULL DEFAULT 0,
    puntos_ronda_j1 INT DEFAULT 0,
    puntos_ronda_j2 INT DEFAULT 0,
    puntos_ronda_j3 INT NOT NULL DEFAULT 0,
    puntos_ronda_j4 INT NOT NULL DEFAULT 0,
    resultado_pd VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    resultado_confirmado BOOLEAN DEFAULT FALSE,
    ronda INT DEFAULT 1,
    mesa INT,
    fecha_partida TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    primer_jugador INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_partidas_dracula_j3 (jugador3_id),
    INDEX idx_partidas_dracula_j4 (jugador4_id),
    FOREIGN KEY (torneo_id) REFERENCES torneos_sistemas(id) ON DELETE CASCADE,
    FOREIGN KEY (jugador1_id) REFERENCES jugador_torneo_dracula(id),
    FOREIGN KEY (jugador2_id) REFERENCES jugador_torneo_dracula(id),
    FOREIGN KEY (jugador3_id) REFERENCES jugador_torneo_dracula(id),
    FOREIGN KEY (jugador4_id) REFERENCES jugador_torneo_dracula(id)
);

/**
CREATE TABLE torneo_dracula_equipo(
  id INT PRIMARY KEY AUTO_INCREMENT,
  torneo_id INT NOT NULL,
  nombre_equipo VARCHAR(150),
  capitan_id INT NOT NULL,
  puntos_victoria_equipo INT DEFAULT 0,
  puntos_ronda_equipo INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  pagado ENUM ('pendiente', 'pagado') DEFAULT 'pendiente',
 FOREIGN KEY (torneo_id) REFERENCES torneos_sistemas(id) ON DELETE CASCADE
 FOREIGN KEY (capitan_id) REFERENCES usuarios(id) ON DELETE CASCADE,
)

CREATE TABLE  equipo_miembros (
  id INT PRIMARY KEY AUTO_INCREMENT,
  equipo_id INT NOT NULL,
  usuario_id INT NOT NULL,
  jugador_eq_id INT NOT NULL,
  fecha_union TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (equipo_id) REFERENCES torneo_dracula_equipo(id) ON DELETE CASCADE,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  FOREIGN KEY (jugador_eq_id) REFERENCES jugador_torneo_dracula(id) ON DELETE CASCADE,
  UNIQUE KEY unique_equipo_usuario_jugador (equipo_id, usuario_id, jugador_eq_id)
);


CREATE TABLE clasificacion_equipos_dracula (
  id INT PRIMARY KEY AUTO_INCREMENT,
  torneo_id INT NOT NULL,
  equipo_id INT NOT NULL,
  partidas_jugadas INT DEFAULT 0, 
  partidas_ganadas INT DEFAULT 0,
  partidas_empatadas INT DEFAULT 0,
  partidas_perdidas INT DEFAULT 0,
  puntos_victoria_eq_totales INT DEFAULT 0,
  puntos_ronda_eq_totales INT DEFAULT 0,
  FOREIGN KEY (torneo_id) REFERENCES torneos_sistemas(id) ON DELETE CASCADE,
  FOREIGN KEY (equipo_id) REFERENCES torneo_dracula_equipo(id) ON DELETE CASCADE,
  UNIQUE KEY unique_torneo_equipo (torneo_id, equipo_id)
);
*/