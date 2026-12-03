#include <avr/io.h>
#include <freeRTOS.h>
#include <task.h>

const unsigned char codeAff[10] =
    { 0x7E, 0x0C, 0x37, 0x1F, 0x4D, 0x5B, 0x7B, 0x0E, 0x7F, 0x5F };

void compteur()
{
    TickType_t reveil = 0;
    unsigned char i;

    PORTC = 0x40;                       // afficheur du centre
    while (1)
    {
        for (i = 0; i < 3; i++)
        {
            PORTA = codeAff[i];         // affiche 0, puis 1, puis 2
            vTaskDelay(50);             // 50 ticks = 100 ms
        }
        vTaskDelayUntil(&reveil, 500);  // rendez-vous toutes les 1 s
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
