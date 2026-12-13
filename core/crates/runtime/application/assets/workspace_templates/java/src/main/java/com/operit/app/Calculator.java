package com.operit.app;

/**
 * Simple calculator class
 * Demonstrates class structure and unit tests
 */
public class Calculator {
    
    /**
     * Addition
     */
    public int add(int a, int b) {
        return a + b;
    }
    
    /**
     * Subtraction
     */
    public int subtract(int a, int b) {
        return a - b;
    }
    
    /**
     * Multiplication
     */
    public int multiply(int a, int b) {
        return a * b;
    }
    
    /**
     * Division
     */
    public double divide(int a, int b) {
        if (b == 0) {
            throw new ArithmeticException("Divisor cannot be 0");
        }
        return (double) a / b;
    }
    
    /**
     * Sum an array
     */
    public int sum(int[] numbers) {
        int total = 0;
        for (int num : numbers) {
            total += num;
        }
        return total;
    }
}
