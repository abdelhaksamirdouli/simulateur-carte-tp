#include <avr/io.h>
#include <freeRTOS.h>
#include <task.h>

const unsigned char codeAff[10] =
    { 0x7E, 0x0C, 0x37, 0x1F, 0x4D, 0x5B, 0x7B, 0x0E, 0x7F, 0x5F };

unsigned int n = 0;     // compteur de 0 à 999

// +1 à chaque tick, et un seul chiffre affiché par tick
void compteur()
{
    TickType_t reveil = 0;

    while (1)
    {
        n++;
        if (n == 1000) n = 0;
        PORTC = 0x00;                   // centaines à gauche
        PORTA = codeAff[n / 100];
        PORTC = 0x80;
        vTaskDelayUntil(&reveil, 1);

        n++;
        if (n == 1000) n = 0;
        PORTC = 0x00;                   // dizaines au centre
        PORTA = codeAff[(n / 10) % 10];
        PORTC = 0x40;
        vTaskDelayUntil(&reveil, 1);

        n++;
        if (n == 1000) n = 0;
        PORTC = 0x00;                   // unités à droite
        PORTA = codeAff[n % 10];
        PORTC = 0x20;
        vTaskDelayUntil(&reveil, 1);
    }
}

int main(void)
{
    DDRA = 0xFF;
    DDRC = 0xF0;
    xTaskCreate(compteur, "cpt", 128, NULL, 2, NULL);
    vTaskStartScheduler();
    while (1)
    {
    }
}
