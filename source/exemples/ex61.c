#include <avr/io.h>
#include <avr/interrupt.h>
#include <freeRTOS.h>
#include <task.h>

const unsigned char codeAff[10] =
    { 0x7E, 0x0C, 0x37, 0x1F, 0x4D, 0x5B, 0x7B, 0x0E, 0x7F, 0x5F };

// Cas 1 : T1 = 2 et T2 = 1     Cas 2 : T1 = 1 et T2 = 2
#define PRIO_T1  2
#define PRIO_T2  1

volatile unsigned int duree = 0;    // durée mesurée, en ticks
TaskHandle_t tacheT2;

void T1()                           // affiche la durée sur 3 chiffres
{
    TickType_t reveil = 0;
    while (1)
    {
        PORTC = 0x00;
        PORTA = codeAff[duree / 100];
        PORTC = 0x80;
        vTaskDelayUntil(&reveil, 1);

        PORTC = 0x00;
        PORTA = codeAff[(duree / 10) % 10];
        PORTC = 0x40;
        vTaskDelayUntil(&reveil, 1);

        PORTC = 0x00;
        PORTA = codeAff[duree % 10];
        PORTC = 0x20;
        vTaskDelayUntil(&reveil, 1);
    }
}

void T2()                           // long calcul, réveillé par INT0
{
    TickType_t debut;
    long i;
    while (1)
    {
        vTaskSuspend(NULL);         // attend INT0
        debut = xTaskGetTickCount();
        for (i = 0; i < 654321; i++)
            asm("NOP");             // ne fait rien, longtemps
        duree = xTaskGetTickCount() - debut;
    }
}

ISR(INT0_vect)
{
    xTaskResumeFromISR(tacheT2);
}

int main(void)
{
    DDRA = 0xFF;
    DDRC = 0xF0;
    DDRD &= ~0b00000001;
    PORTD |= 0b00000001;
    EICRA = 0b00000010;
    EIFR  = 0b00000001;
    EIMSK = 0b00000001;
    sei();

    xTaskCreate(T1, "T1", 128, NULL, PRIO_T1, NULL);
    xTaskCreate(T2, "T2", 128, NULL, PRIO_T2, &tacheT2);
    vTaskStartScheduler();
    while (1)
    {
    }
}
