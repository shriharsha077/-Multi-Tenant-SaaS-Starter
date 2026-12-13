package dev.meterflow;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice
class ErrorHandler {
    record Problem(String code, String message, Object requestId) {}

    @ExceptionHandler(ApiError.class)
    ResponseEntity<Problem> handle(ApiError error, HttpServletRequest request) {
        return ResponseEntity.status(error.status()).body(
                new Problem(error.code(), error.getMessage(), request.getAttribute("requestId")));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class})
    ResponseEntity<Problem> invalid(HttpServletRequest request) {
        return handle(new ApiError(400, "INVALID_INPUT", "Check the supplied fields."), request);
    }

    @ExceptionHandler({DataAccessException.class, TransactionException.class})
    ResponseEntity<Problem> unavailable(HttpServletRequest request) {
        return handle(new ApiError(503, "DEPENDENCY_UNAVAILABLE", "Storage unavailable."), request);
    }
}
