FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN mvn -B -ntp -Dmaven.test.skip=true package

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
COPY --chown=10001:10001 --from=build /app/target/*.jar app.jar
USER 10001
ENTRYPOINT ["java","-jar","app.jar"]
