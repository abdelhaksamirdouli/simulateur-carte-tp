#include <avr/io.h>
#include <avr/interrupt.h>
#include <freeRTOS.h>
#include <task.h>
#include <timers.h>

TimerHandle_t timer1, timer2;

void fin1()                 // timer1 fini : éteint PA7
{
    PORTA &= ~0b10000000;
}

void fin2()                 // timer2 fini : éteint PA0
{
    PORTA &= ~0b00000001;
}

ISR(INT1_vect)
{
    PORTA |= 0b10000000;                // allume PA7
    xTimerStartFromISR(timer1, NULL);   // compte 1 s
}

ISR(INT0_vect)
{
    PORTA |= 0b00000001;                // allume PA0
    xTimerStartFromISR(timer2, NULL);
}

int main(void)
{
    DDRA = 0xFF;
    DDRC = 0xF0;
    PORTC = 0x10;           // les LEDs
    PORTA = 0x00;
    DDRD &= ~0b00000011;
    PORTD |= 0b00000011;

    // 500 ticks = 1 s, pdFALSE = une seule fois
    timer1 = xTimerCreate("T1", 500, pdFALSE, NULL, fin1);
    timer2 = xTimerCreate("T2", 500, pdFALSE, NULL, fin2);

    EICRA = 0b00001010;
    EIFR  = 0b00000011;
    EIMSK = 0b00000011;
    sei();

    vTaskStartScheduler();  // fait tourner les timers
    while (1)
    {
    }
}
