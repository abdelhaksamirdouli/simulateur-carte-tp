#include <avr/io.h>
#include <freeRTOS.h>
#include <task.h>

const unsigned char codeAff[10] =
    { 0x7E, 0x0C, 0x37, 0x1F, 0x4D, 0x5B, 0x7B, 0x0E, 0x7F, 0x5F };

// Les 4 cas : ne changer que ces 3 lignes
#define PRIO_CPT    2   // cas 1 : 2   cas 2 : 1   cas 3 : 1   cas 4 : 1
#define PRIO_DECPT  1   // cas 1 : 1   cas 2 : 1   cas 3 : 2   cas 4 : 1
#define DECALAGE    0   // cas 4 : 64 (128 ms), sinon 0

void compteur()             // afficheur de droite
{
    TickType_t reveil = 0;
    unsigned char n = 0;

    while (1)
    {
        n++;
        if (n == 10) n = 0;
        PORTC = 0x00;
        PORTA = codeAff[n];
        PORTC = 0x20;
        vTaskDelayUntil(&reveil, 128);  // 128 ticks = 256 ms
    }
}

void decompteur()           // afficheur de gauche
{
    TickType_t reveil = 0;
    unsigned char n = 0;

    vTaskDelayUntil(&reveil, DECALAGE); // cas 4 : démarre 128 ms plus tard
    while (1)
    {
        if (n == 0) n = 10;
        n--;
        PORTC = 0x00;
        PORTA = codeAff[n];
        PORTC = 0x80;
        vTaskDelayUntil(&reveil, 128);
    }
}

int main(void)
{
    DDRA = 0xFF;
    DDRC = 0xF0;
    xTaskCreate(compteur,   "cpt",   128, NULL, PRIO_CPT,   NULL);
    xTaskCreate(decompteur, "decpt", 128, NULL, PRIO_DECPT, NULL);
    vTaskStartScheduler();
    while (1)
    {
    }
}
