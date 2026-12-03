#include <avr/io.h>
#include <avr/interrupt.h>
#include <freeRTOS.h>
#include <task.h>

const unsigned char codeAff[10] =
    { 0x7E, 0x0C, 0x37, 0x1F, 0x4D, 0x5B, 0x7B, 0x0E, 0x7F, 0x5F };

volatile unsigned char droite = 0;
volatile unsigned char gauche = 0;
volatile unsigned char arret = 0;   // 1 : INT0 demande l'arrêt

TaskHandle_t tacheDroite;           // pour désigner la tâche à réveiller

void compteurDroite()               // celui qu'on arrête et qu'on relance
{
    TickType_t reveil = 0;
    while (1)
    {
        vTaskDelayUntil(&reveil, 128);
        if (arret == 1)
        {
            arret = 0;
            vTaskSuspend(NULL);             // je m'endors...
            reveil = xTaskGetTickCount();   // ...réveillé par INT1 : on repart d'ici
        }
        droite++;
        if (droite == 10) droite = 0;
    }
}

void compteurGauche()               // compte toujours
{
    TickType_t reveil = 0;
    while (1)
    {
        vTaskDelayUntil(&reveil, 128);
        gauche++;
        if (gauche == 10) gauche = 0;
    }
}

ISR(INT0_vect)                      // INT0 : arrêter
{
    arret = 1;
}

ISR(INT1_vect)                      // INT1 : relancer
{
    xTaskResumeFromISR(tacheDroite);
}

void affichage()                        // la SEULE qui touche aux ports
{
    TickType_t reveil = 0;
    while (1)
    {
        PORTC = 0x00;
        PORTA = codeAff[gauche];
        PORTC = 0x80;                   // gauche
        vTaskDelayUntil(&reveil, 1);

        PORTC = 0x00;
        PORTA = codeAff[droite];
        PORTC = 0x20;                   // droite
        vTaskDelayUntil(&reveil, 1);
    }
}

int main(void)
{
    DDRA = 0xFF;
    DDRC = 0xF0;

    DDRD &= ~0b00000011;    // PD0 (INT0) et PD1 (INT1) en entrée
    PORTD |= 0b00000011;    // résistances de tirage
    EICRA = 0b00001010;     // INT0 et INT1 sur front descendant
    EIFR  = 0b00000011;
    EIMSK = 0b00000011;     // active INT0 et INT1
    sei();

    xTaskCreate(compteurDroite, "cptD", 128, NULL, 1, &tacheDroite);
    xTaskCreate(compteurGauche, "cptG", 128, NULL, 1, NULL);
    xTaskCreate(affichage,      "aff",  128, NULL, 2, NULL);
    vTaskStartScheduler();
    while (1)
    {
    }
}
