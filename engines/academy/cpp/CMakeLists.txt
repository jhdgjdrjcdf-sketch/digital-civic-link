
cmake_minimum_required(VERSION 3.20)

project(DCLAcademyAssessment LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(
    dcl_assessment
    STATIC
    src/assessment.cpp
)

target_include_directories(
    dcl_assessment
    PUBLIC
    include
)

set_target_properties(
    dcl_assessment
    PROPERTIES
    POSITION_INDEPENDENT_CODE ON
)
