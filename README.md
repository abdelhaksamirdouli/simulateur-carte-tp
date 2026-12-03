# Simulateur de la carte TP (ATmega2560 + FreeRTOS)

Simulateur en ligne de la carte du TP Systèmes temps réel (Polytech Lille) : on écrit son programme C, on clique sur « Compiler et lancer », et la carte s'anime (3 afficheurs 7 segments, 8 LEDs, boutons INT0/INT1, clavier 4×4).

**Utiliser en ligne :** ouvrir `index.html` (ou la page GitHub Pages du dépôt).

## Ce qui est simulé
- Ports A, C, D (`DDRx`, `PORTx`, `PINx`), afficheurs (PORTC 0x80 / 0x40 / 0x20), LEDs (0x10), clavier (colonnes PC7–PC4, lignes PC3–PC0).
- Interruptions INT0 / INT1 (`EICRA`, `EIMSK`, `EIFR`, `sei`), avec rebonds en option.
- FreeRTOS : `xTaskCreate`, `vTaskDelay`, `vTaskDelayUntil`, priorités, préemption, time slicing, `vTaskSuspend` / `xTaskResumeFromISR`, sections critiques, timers logiciels, `_delay_ms`. Tick = 2 ms.
- Éditeur aux couleurs de Code::Blocks : indentation automatique, complétion, paires de parenthèses, surlignage des occurrences.

## Limites
Le C est traduit dans le navigateur (ce n'est pas le vrai compilateur avr-gcc) : pas de pointeurs (sauf `&variable`), pas de `struct`, pas de CAN ni de liaison série. Les durées d'exécution sont approchées. Un programme qui marche ici doit encore être vérifié sur la carte.

Les programmes enregistrés sont gardés dans le navigateur (localStorage).

## Modifier le simulateur
`index.html` est généré à partir de `source/` :
```
cd source
python3 build.py      # écrit index.html dans source/ ; le copier à la racine
```
- `source/engine.js` : traducteur C → JavaScript, modèle de la carte et de FreeRTOS
- `source/page2.html` : l'interface
- `source/exemples/*.c` : les exemples du menu
