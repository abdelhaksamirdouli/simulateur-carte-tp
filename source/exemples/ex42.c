#include <avr/io.h>
#include <freeRTOS.h>
#include <task.h>

const unsigned char codeAff[10] =
    { 0x7E, 0x0C, 0x37, 0x1F, 0x4D, 0x5B, 0x7B, 0x0E, 0x7F, 0x5F };

volatile unsigned char droite = 0;  // écrite par compteur
volatile unsigned char gauche = 9;  // écrite par decompteur

void compteur()
{
    TickType_t reveil = 0;
    while (1)
    {
        vTaskDelayUntil(&reveil, 128);  // toutes les 256 ms
        droite++;
        if (droite == 10) droite = 0;
    }
}

void decompteur()
{
    TickType_t reveil = 0;
    while (1)
    {
        vTaskDelayUntil(&reveil, 128);  // toutes les 256 ms
        if (gauche == 0) gauche = 10;
        gauche--;
    }
}

void affichage()                        // la SEULE qui touche aux ports
{
    TickType_t reveil = 0;
    while (1)
    {
        PORTC = 0x00;                   // éteindre
        PORTA = codeAff[gauche];        // motif
        PORTC = 0x80;                   // allumer à gauche
        vTaskDelayUntil(&reveil, 1);

        PORTC = 0x00;
        PORTA = codeAff[droite];
        PORTC = 0x20;                   // allumer à droite
        vTaskDelayUntil(&reveil, 1);
    }
}

int main(void)
{
    DDRA = 0xFF;
    DDRC = 0xF0;
    xTaskCreate(compteur,   "cpt",   128, NULL, 1, NULL);
    xTaskCreate(decompteur, "decpt", 128, NULL, 1, NULL);
    xTaskCreate(affichage,  "aff",   128, NULL, 2, NULL);
    vTaskStartScheduler();
    while (1)
    {
    }
}
