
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

include(CTest)

if(BUILD_TESTING)
    add_executable(
        assessment_test
        tests/assessment_test.cpp
    )

    target_link_libraries(
        assessment_test
        PRIVATE
        dcl_assessment
    )

    add_test(
        NAME assessment_test
        COMMAND assessment_test
    )
endif()
