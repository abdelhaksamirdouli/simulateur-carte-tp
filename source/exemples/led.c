#include <avr/io.h>
#include <util/delay.h>

// Sans FreeRTOS : une LED allumée à la fois (chenillard)
int main(void)
{
    unsigned char k = 0;

    DDRA = 0xFF;            // port A en sortie
    DDRC = 0xF0;
    PORTC = 0x10;           // on choisit les LEDs

    while (1)
    {
        PORTA = (1 << k);   // allume la LED numéro k
        _delay_ms(200);     // attend 200 ms
        k++;
        if (k == 8)
            k = 0;
    }
}
