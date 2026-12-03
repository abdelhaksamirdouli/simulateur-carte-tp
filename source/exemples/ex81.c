#include <avr/io.h>
#include <avr/interrupt.h>
#include <freeRTOS.h>
#include <task.h>

TaskHandle_t t0, t1;

void tache0()               // LED de droite (PA0)
{
    long i;
    while (1)
    {
        vTaskSuspend(NULL); // attend INT0
        for (i = 0; i < 500000; i++)
            PORTA = 0b00000001;
        PORTA = 0;
    }
}

void tache1()               // LED de gauche (PA7)
{
    long i;
    while (1)
    {
        vTaskSuspend(NULL); // attend INT1
        for (i = 0; i < 500000; i++)
            PORTA = 0b10000000;
        PORTA = 0;
    }
}

ISR(INT0_vect)
{
    xTaskResumeFromISR(t0);
}

ISR(INT1_vect)
{
    xTaskResumeFromISR(t1);
}

int main(void)
{
    DDRA = 0xFF;
    DDRC = 0xF0;
    PORTC = 0x10;           // les LEDs
    DDRD &= ~0b00000011;
    PORTD |= 0b00000011;
    EICRA = 0b00001010;
    EIFR  = 0b00000011;
    EIMSK = 0b00000011;
    sei();

    xTaskCreate(tache0, "t0", 128, NULL, 1, &t0);   // même priorité
    xTaskCreate(tache1, "t1", 128, NULL, 1, &t1);
    vTaskStartScheduler();
    while (1)
    {
    }
}
