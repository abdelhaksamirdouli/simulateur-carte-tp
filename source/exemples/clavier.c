#include <avr/io.h>
#include <freeRTOS.h>
#include <task.h>

const unsigned char codeAff[10] =
    { 0x7E, 0x0C, 0x37, 0x1F, 0x4D, 0x5B, 0x7B, 0x0E, 0x7F, 0x5F };

const unsigned char codeTouche[10] =
    { 0x41, 0x88, 0x48, 0x28, 0x84, 0x44, 0x24, 0x82, 0x42, 0x22 };

unsigned char chiffre = 0;          // dernière touche appuyée

void clavier()
{
    TickType_t reveil = 0;
    unsigned char i;
    while (1)
    {
        PORTA = 0x00;                       // bus vidé
        for (i = 0; i < 10; i++)
        {
            PORTC = codeTouche[i];          // alimente la colonne de la touche i
            if (PINC == codeTouche[i])      // le 1 ressort par sa ligne ?
                chiffre = i;
        }
        PORTC = 0x00;
        PORTA = codeAff[chiffre];
        PORTC = 0x20;                       // afficheur de droite
        vTaskDelayUntil(&reveil, 10);       // toutes les 20 ms
    }
}

int main(void)
{
    DDRA = 0xFF;
    DDRC = 0xF0;
    xTaskCreate(clavier, "clav", 128, NULL, 2, NULL);
    vTaskStartScheduler();
    while (1)
    {
    }
}
