#include <avr/io.h>
#include <freeRTOS.h>
#include <task.h>

const unsigned char codeAff[10] =
    { 0x7E, 0x0C, 0x37, 0x1F, 0x4D, 0x5B, 0x7B, 0x0E, 0x7F, 0x5F };

// Code du polycopié : on ne voit que 5, 6, 7, 8, 9. Pourquoi ?
void compteur()
{
    TickType_t reveil = 0;
    unsigned char i;

    PORTC = 0x40;                           // afficheur du centre
    while (1)
    {
        for (i = 0; i < 10; i++)
        {
            PORTA = codeAff[i];
            vTaskDelayUntil(&reveil, 100);  // 100 ticks = 200 ms
        }
        vTaskDelay(500);                    // pause de 1 s
        // correction : ajouter  reveil = xTaskGetTickCount();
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
